import { Router } from 'express';
import Incident from '../models/Incident.js';
import { HttpError } from '../middleware/errors.js';
import { createIncident } from '../services/incident-creation.js';
import { readFields, requireId } from './input.js';
import { incidentFilters, incidentUpdates } from './incident-fields.js';

const router = Router();
const editable = ['title', 'description', 'severity', 'assignee'];

router.get('/', async (req, res) => {
  res.json(await Incident.find(incidentFilters(req.query)));
});

router.post('/', async (req, res) => {
  const fields = readFields(req.body, ['serviceId', ...editable]);
  requireId(fields.serviceId, 'serviceId');
  res.status(201).json(await createIncident(fields));
});

router.get('/:id', async (req, res) => {
  const incident = await Incident.findById(requireId(req.params.id));
  if (!incident) throw new HttpError(404, 'Incident not found');
  res.json(incident);
});

router.patch('/:id', async (req, res) => {
  const id = requireId(req.params.id);
  const fields = readFields(req.body, [...editable, 'status']);
  const current = await Incident.findById(id).select('status archivedAt');
  if (!current) throw new HttpError(404, 'Incident not found');
  if (current.archivedAt) throw new HttpError(409, 'Incident is archived');

  const filter = { _id: id, archivedAt: null };
  if (fields.status !== undefined) filter.status = current.status;
  const updated = await Incident.findOneAndUpdate(
    filter,
    incidentUpdates(current.status, fields),
    { returnDocument: 'after', runValidators: true },
  );
  if (!updated) throw new HttpError(409, 'Incident changed during update');
  res.json(updated);
});

router.delete('/:id', async (req, res) => {
  const id = requireId(req.params.id);
  const result = await Incident.updateOne(
    { _id: id, archivedAt: null },
    { $set: { archivedAt: new Date() } },
  );
  if (!result.matchedCount && !await Incident.exists({ _id: id })) {
    throw new HttpError(404, 'Incident not found');
  }
  res.sendStatus(204);
});

export default router;
