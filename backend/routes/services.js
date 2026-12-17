import { Router } from 'express';
import Service from '../models/Service.js';
import { HttpError } from '../middleware/errors.js';
import { finishPendingIncident, writeConcern } from '../services/incident-creation.js';
import { readFields, requireId } from './input.js';

const router = Router();
const fields = ['name', 'description'];

router.get('/', async (_req, res) => {
  res.json(await Service.find({ deletedAt: null }));
});

router.post('/', async (req, res) => {
  res.status(201).json(await Service.create(readFields(req.body, fields)));
});

router.get('/:id', async (req, res) => {
  const service = await Service.findOne({ _id: requireId(req.params.id), deletedAt: null });
  if (!service) throw new HttpError(404, 'Service not found');
  res.json(service);
});

router.patch('/:id', async (req, res) => {
  const service = await Service.findOneAndUpdate(
    { _id: requireId(req.params.id), deletedAt: null },
    { $set: readFields(req.body, fields) },
    { returnDocument: 'after', runValidators: true },
  );
  if (!service) throw new HttpError(404, 'Service not found');
  res.json(service);
});

router.delete('/:id', async (req, res) => {
  const service = await Service.findOneAndUpdate(
    { _id: requireId(req.params.id), deletedAt: null },
    { $set: { deletedAt: new Date() } },
    { returnDocument: 'after', writeConcern },
  ).select('+pendingIncident').lean();
  if (!service) throw new HttpError(404, 'Service not found');
  if (service.pendingIncident) await finishPendingIncident(service._id, service.pendingIncident);
  res.sendStatus(204);
});

export default router;
