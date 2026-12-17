import assert from 'node:assert/strict';
import test from 'node:test';
import { readConfig } from '../config/database.js';
import Incident from '../models/Incident.js';
import Service from '../models/Service.js';
import { incidentFilters, incidentUpdates } from '../routes/incident-fields.js';

const serviceId = '507f1f77bcf86cd799439011';

test('startup configuration validates MongoDB URI and defaults to port 5001', () => {
  const MONGODB_URI = 'mongodb://localhost/opstrack';
  assert.deepEqual(readConfig({ MONGODB_URI }), { uri: MONGODB_URI, port: 5001 });
  assert.equal(readConfig({ MONGODB_URI, PORT: '6000' }).port, 6000);
  assert.throws(() => readConfig({}), /MONGODB_URI/);
  assert.throws(() => readConfig({ MONGODB_URI, PORT: 'abc' }), /PORT/);
});

test('models validate required fields and default incident severity and history', async () => {
  await assert.rejects(new Service({ name: ' ' }).validate(), /name/);
  await assert.rejects(new Incident({ title: 'Example', serviceId, severity: 'urgent' }).validate(), /severity/);
  const incident = new Incident({ title: ' Example ', serviceId });
  await incident.validate();
  assert.equal(incident.title, 'Example');
  assert.equal(incident.severity, 'medium');
  assert.equal(incident.statusHistory[0].toStatus, 'open');
  assert.equal(incident.statusHistory[0].fromStatus, null);
});

test('transitions append history and set resolution time only on resolution', () => {
  const now = new Date();
  assert.deepEqual(incidentUpdates('investigating', { status: 'resolved' }, now), {
    $set: { status: 'resolved', resolvedAt: now },
    $push: { statusHistory: { fromStatus: 'investigating', toStatus: 'resolved', changedAt: now } },
  });
  assert.deepEqual(incidentUpdates('resolved', { status: 'resolved' }), {
    $set: { status: 'resolved' },
  });
  assert.throws(() => incidentUpdates('resolved', { status: 'open' }), { status: 409 });
  assert.throws(() => incidentUpdates('open', { status: 'unknown' }), { status: 400 });
});

test('filters combine validated values with a literal case-insensitive title search', () => {
  const filter = incidentFilters({ status: 'open', severity: 'high', serviceId, q: 'DB [X].*' });
  assert.equal(filter.status, 'open');
  assert.equal(filter.severity, 'high');
  assert.equal(filter.serviceId, serviceId);
  assert.equal(filter.archivedAt, null);
  const search = new RegExp(filter.title.$regex, filter.title.$options);
  assert.ok(search.test('Warning: db [x].* stalled'));
  assert.ok(!search.test('Warning: DB X stalled'));
  assert.throws(() => incidentFilters({ status: ['open'] }), { status: 400 });
  assert.throws(() => incidentFilters({ serviceId: 'bad-id' }), { status: 400 });
  assert.throws(() => incidentFilters({ q: 'a'.repeat(121) }), { status: 400 });
});
