import mongoose from 'mongoose';
import { HttpError } from '../middleware/errors.js';

export function requireId(value, field = 'id') {
  if (!mongoose.isObjectIdOrHexString(value)) {
    throw new HttpError(400, `Invalid ${field}`);
  }
  return value;
}

export function readFields(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Expected a JSON object');
  }

  const fields = Object.entries(body);
  if (!fields.length) throw new HttpError(400, 'Provide at least one field');

  for (const [key, value] of fields) {
    if (!allowed.includes(key)) throw new HttpError(400, `Unsupported field: ${key}`);
    if (typeof value !== 'string' && !(key === 'assignee' && value === null)) {
      throw new HttpError(400, `Invalid ${key}`);
    }
  }
  return Object.fromEntries(fields);
}
