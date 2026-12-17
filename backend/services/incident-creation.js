import { HttpError } from '../middleware/errors.js';
import Incident from '../models/Incident.js';
import Service from '../models/Service.js';

export const writeConcern = { w: 1, j: true };

export async function createIncident(fields) {
  const incident = new Incident(fields);
  await incident.validate();
  const now = new Date();
  const pending = { ...incident.toObject(), createdAt: now, updatedAt: now, __v: 0 };
  const active = { _id: pending.serviceId, deletedAt: null };

  while (true) {
    // Reservation and deletion both condition their writes on this service being active.
    const reservation = await Service.updateOne(
      { ...active, pendingIncident: { $exists: false } },
      { $set: { pendingIncident: pending } },
      { timestamps: false, writeConcern },
    );
    if (reservation.matchedCount) {
      await finishPendingIncident(pending.serviceId, pending);
      return pending;
    }

    const service = await Service.findOne(active).select('+pendingIncident').lean();
    if (!service) throw new HttpError(404, 'Active service not found');
    if (service.pendingIncident) await finishPendingIncident(service._id, service.pendingIncident);
  }
}

export async function finishPendingIncident(serviceId, pending) {
  const identity = { _id: pending._id, serviceId };
  try {
    // Only the first worker inserts. Later workers must preserve any incident updates.
    await Incident.collection.updateOne(identity, { $setOnInsert: pending }, { upsert: true, writeConcern });
  } catch (error) {
    if (error.code !== 11000 || !await Incident.exists(identity)) throw error;
  }

  await Service.updateOne(
    { _id: serviceId, 'pendingIncident._id': pending._id },
    { $unset: { pendingIncident: 1 } },
    { timestamps: false, writeConcern },
  );
}

export async function recoverPendingIncidents() {
  const services = Service.find({ 'pendingIncident._id': { $exists: true } })
    .select('+pendingIncident').lean().cursor();
  const errors = [];
  for await (const service of services) {
    try {
      await finishPendingIncident(service._id, service.pendingIncident);
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length) throw new AggregateError(errors, 'Could not recover pending incidents');
}
