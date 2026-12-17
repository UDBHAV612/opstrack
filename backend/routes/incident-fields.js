import { HttpError } from '../middleware/errors.js';
import { severities, statuses } from '../models/Incident.js';
import { requireId } from './input.js';

const transitions = {
  open: ['investigating', 'resolved'],
  investigating: ['resolved'],
  resolved: [],
};

export function incidentUpdates(current, fields, now = new Date()) {
  const status = fields.status;
  if (status === undefined || current === status) return { $set: fields };
  if (!statuses.includes(status)) throw new HttpError(400, 'Invalid status');
  if (!transitions[current].includes(status)) {
    throw new HttpError(409, 'Invalid incident status transition');
  }

  return {
    $set: status === 'resolved' ? { ...fields, resolvedAt: now } : fields,
    $push: { statusHistory: { fromStatus: current, toStatus: status, changedAt: now } },
  };
}

export function incidentFilters(query) {
  const filter = { archivedAt: null };
  const { status, severity, serviceId, q } = query;
  if (status !== undefined) {
    if (!statuses.includes(status)) throw new HttpError(400, 'Invalid status');
    filter.status = status;
  }
  if (severity !== undefined) {
    if (!severities.includes(severity)) throw new HttpError(400, 'Invalid severity');
    filter.severity = severity;
  }
  if (serviceId !== undefined) filter.serviceId = requireId(serviceId, 'serviceId');
  if (q !== undefined) {
    if (typeof q !== 'string' || !q.trim() || q.length > 120) {
      throw new HttpError(400, 'Title search must contain 1 to 120 characters');
    }
    filter.title = { $regex: escapeSearch(q.trim()), $options: 'i' };
  }
  return filter;
}

function escapeSearch(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
