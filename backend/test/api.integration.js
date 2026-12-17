import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import app from '../app.js';
import { connectDatabase } from '../config/database.js';
import Incident from '../models/Incident.js';
import Service from '../models/Service.js';
import { finishPendingIncident, recoverPendingIncidents } from '../services/incident-creation.js';

const host = '127.0.0.1';
let directory;
let mongo;
let mongoClosed;
let server;
let base;

async function availablePort() {
  const probe = createServer().listen(0, host);
  await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
}

function waitForMongo(child) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => finish(new Error('Timed out starting mongod')), 10000);
    let output = '';

    function read(chunk) {
      output = (output + chunk.toString()).slice(-4000);
      if (output.includes('Waiting for connections')) finish();
    }

    function exited(code) {
      finish(new Error(`mongod exited with code ${code}: ${output}`));
    }

    function finish(error) {
      clearTimeout(timeout);
      child.stdout.off('data', read);
      child.stderr.off('data', read);
      child.off('exit', exited);
      child.off('error', finish);
      if (error) reject(error);
      else resolve();
    }

    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.once('exit', exited);
    child.once('error', finish);
  });
}

before(async () => {
  const port = await availablePort();
  directory = await mkdtemp(join(tmpdir(), 'opstrack-test-'));
  mongo = spawn('mongod', ['--dbpath', directory, '--bind_ip', host, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  mongoClosed = new Promise(resolve => mongo.once('close', resolve));
  await waitForMongo(mongo);
  mongo.stdout.resume();
  mongo.stderr.resume();
  await connectDatabase(`mongodb://${host}:${port}/opstrack_test`);
  server = app.listen(0, host);
  await once(server, 'listening');
  base = `http://${host}:${server.address().port}/api`;
});

after(async () => {
  try {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
  } finally {
    if (mongo) {
      mongo.kill();
      await mongoClosed;
    }
    if (directory) await rm(directory, { recursive: true, force: true });
  }
});

async function request(path, method = 'GET', body) {
  const response = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  return {
    code: response.status,
    body: response.status === 204 ? undefined : await response.json(),
    cors: response.headers.get('access-control-allow-origin'),
  };
}

test('health, CORS and JSON errors', async () => {
  assert.deepEqual(await request('/health'), { code: 200, body: { status: 'ok' }, cors: '*' });
  assert.equal((await request('/services/bad-id')).code, 400);
  assert.equal((await request('/missing')).code, 404);
  const malformed = await fetch(base + '/services', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{',
  });
  assert.equal(malformed.status, 400);
  assert.deepEqual(await malformed.json(), { error: 'Malformed JSON' });
});

test('service deletion and incident archival retain incident history', async () => {
  assert.equal((await request('/services', 'POST', { name: ' ' })).code, 400);
  const service = await request('/services', 'POST', { name: 'Database' });
  assert.equal(service.code, 201);
  const serviceId = service.body._id;
  assert.ok(service.body.createdAt);
  const servicePath = '/services/' + serviceId;
  assert.equal((await request(servicePath)).body.name, 'Database');
  assert.equal((await request(servicePath, 'PATCH', { name: 'DB' })).body.name, 'DB');
  assert.equal((await request('/incidents', 'POST', { serviceId, title: 'Bad', severity: 'urgent' })).code, 400);

  const created = await request('/incidents', 'POST', {
    serviceId, title: 'Replica [A] down', severity: 'critical', assignee: 'Operator',
  });
  assert.equal(created.code, 201);
  assert.equal(created.body.status, 'open');
  assert.ok(created.body.createdAt);
  assert.ok(created.body.updatedAt);
  assert.equal(created.body.resolvedAt, null);
  const incidentPath = '/incidents/' + created.body._id;
  const investigating = await request(incidentPath, 'PATCH', { status: 'investigating', assignee: null });
  assert.equal(investigating.code, 200);
  assert.equal(investigating.body.assignee, null);
  assert.equal(investigating.body.resolvedAt, null);
  const resolved = await request(incidentPath, 'PATCH', { status: 'resolved' });
  assert.equal(resolved.code, 200);
  assert.ok(resolved.body.resolvedAt);
  assert.equal(resolved.body.statusHistory[2].changedAt, resolved.body.resolvedAt);
  assert.deepEqual(resolved.body.statusHistory.map(change => change.toStatus), ['open', 'investigating', 'resolved']);
  const repeat = await request(incidentPath, 'PATCH', { status: 'resolved' });
  assert.deepEqual(repeat.body.statusHistory, resolved.body.statusHistory);
  assert.equal(repeat.body.resolvedAt, resolved.body.resolvedAt);
  assert.equal((await request(incidentPath, 'PATCH', { status: 'open' })).code, 409);

  assert.equal((await request(servicePath, 'DELETE')).code, 204);
  assert.equal((await request(servicePath)).code, 404);
  assert.ok(!(await request('/services')).body.some(doc => doc._id === serviceId));
  assert.equal((await request('/incidents', 'POST', { serviceId, title: 'New' })).code, 404);
  const filters = new URLSearchParams({ status: 'resolved', severity: 'critical', serviceId, q: '[a]' });
  assert.deepEqual((await request('/incidents?' + filters)).body.map(doc => doc._id), [created.body._id]);
  filters.set('severity', 'low');
  assert.deepEqual((await request('/incidents?' + filters)).body, []);
  assert.equal((await request('/incidents?status=wrong')).code, 400);
  assert.equal((await request(incidentPath, 'DELETE')).code, 204);
  assert.equal((await request(incidentPath, 'DELETE')).code, 204);
  const archived = await request(incidentPath);
  assert.ok(archived.body.archivedAt);
  assert.equal(archived.body.serviceId, serviceId);
  assert.deepEqual(archived.body.statusHistory, resolved.body.statusHistory);
  assert.ok(!(await request('/incidents')).body.some(doc => doc._id === created.body._id));
  assert.equal((await request(incidentPath, 'PATCH', { title: 'Changed' })).code, 409);
});

test('concurrent resolving requests record exactly one resolution', async () => {
  const service = await request('/services', 'POST', { name: 'Concurrency' });
  const incident = await request('/incidents', 'POST', { serviceId: service.body._id, title: 'Concurrent requests' });
  const path = '/incidents/' + incident.body._id;
  const results = await Promise.all([
    request(path, 'PATCH', { status: 'resolved' }),
    request(path, 'PATCH', { status: 'resolved' }),
  ]);
  assert.ok(results.some(result => result.code === 200));
  assert.ok(results.every(result => [200, 409].includes(result.code)));
  const final = (await request(path)).body;
  assert.equal(final.status, 'resolved');
  assert.equal(final.statusHistory.length, 2);
  assert.equal(final.statusHistory[1].changedAt, final.resolvedAt);
});

async function createService(name) {
  const service = await request('/services', 'POST', { name });
  assert.equal(service.code, 201);
  return service.body._id;
}

function readService(id) {
  return Service.findById(id).select('+pendingIncident').lean();
}

function pauseReservation(t, afterWrite) {
  const reached = Promise.withResolvers();
  const release = Promise.withResolvers();
  const updateOne = Service.collection.updateOne;
  let paused = false;
  t.mock.method(Service.collection, 'updateOne', async function (filter, update, options) {
    if (paused || !update.$set?.pendingIncident) return updateOne.call(this, filter, update, options);
    paused = true;
    const result = afterWrite ? await updateOne.call(this, filter, update, options) : undefined;
    reached.resolve(update.$set.pendingIncident);
    await release.promise;
    return result ?? updateOne.call(this, filter, update, options);
  });
  return {
    reached: async create => Promise.race([
      reached.promise,
      create.then(result => assert.fail(`Create returned ${result.code} before reaching the reservation barrier`)),
    ]),
    release: release.resolve,
  };
}

test('deletion before reservation rejects incident creation', async t => {
  const serviceId = await createService('Deletion first');
  const barrier = pauseReservation(t, false);
  const create = request('/incidents', 'POST', { serviceId, title: 'Rejected incident' });
  try {
    await barrier.reached(create);
    assert.equal((await request('/services/' + serviceId, 'DELETE')).code, 204);
  } finally {
    barrier.release();
    await create;
  }
  assert.equal((await create).code, 404);
  assert.equal(await Incident.countDocuments({ serviceId }), 0);
  assert.equal((await readService(serviceId)).pendingIncident, undefined);
});

test('reservation before deletion preserves the incident and keeps the intent private', async t => {
  const serviceId = await createService('Reservation first');
  const servicePath = '/services/' + serviceId;
  const barrier = pauseReservation(t, true);
  const create = request('/incidents', 'POST', { serviceId, title: 'Accepted incident' });
  let reservedId;
  try {
    reservedId = String((await barrier.reached(create))._id);
    assert.equal(String((await readService(serviceId)).pendingIncident._id), reservedId);
    const { body: services } = await request('/services');
    const { body: service } = await request(servicePath);
    const { body: updated } = await request(servicePath, 'PATCH', { name: 'Still active' });
    for (const response of [services.find(doc => doc._id === serviceId), service, updated]) {
      assert.equal(response._id, serviceId);
      assert.ok(!Object.hasOwn(response, 'pendingIncident'));
    }
    assert.equal((await request(servicePath, 'DELETE')).code, 204);
    assert.equal((await request('/incidents/' + reservedId)).body.serviceId, serviceId);
  } finally {
    barrier.release();
    await create;
  }
  const result = await create;
  assert.equal(result.code, 201);
  assert.equal(result.body._id, reservedId);
  assert.equal(result.body.serviceId, serviceId);
  assert.equal(await Incident.countDocuments({ serviceId }), 1);
  assert.equal((await readService(serviceId)).pendingIncident, undefined);
});

test('concurrent recovery materializes an interrupted reservation on a deleted service', async t => {
  const serviceId = await createService('Interrupted before materialization');
  const insert = t.mock.method(Incident.collection, 'updateOne', async () => {
    throw new Error('Interrupted before materialization');
  });
  assert.equal((await request('/incidents', 'POST', { serviceId, title: '  Recover me  ' })).code, 500);
  const { pendingIncident: pending } = await readService(serviceId);
  assert.ok(pending);
  assert.equal(await Incident.countDocuments({ serviceId }), 0);
  assert.equal((await request('/services/' + serviceId, 'DELETE')).code, 500);
  const tombstone = await readService(serviceId);
  assert.ok(tombstone.deletedAt);
  assert.deepEqual(tombstone.pendingIncident, pending);
  insert.mock.restore();

  await Promise.all([recoverPendingIncidents(), recoverPendingIncidents()]);
  const incidents = await Incident.find({ serviceId }).lean();
  assert.deepEqual(incidents, [pending]);
  assert.equal(incidents[0].title, 'Recover me');
  assert.equal((await readService(serviceId)).pendingIncident, undefined);
});

test('recovery and stale cleanup preserve incident updates and a newer reservation', async t => {
  const serviceId = await createService('Interrupted before cleanup');
  const updateOne = Service.collection.updateOne;
  const cleanup = t.mock.method(Service.collection, 'updateOne', async function (filter, update, options) {
    if (update.$unset?.pendingIncident) throw new Error('Interrupted before cleanup');
    return updateOne.call(this, filter, update, options);
  });
  assert.equal((await request('/incidents', 'POST', { serviceId, title: 'First incident' })).code, 500);
  const { pendingIncident: first } = await readService(serviceId);
  assert.deepEqual(await Incident.findById(first._id).lean(), first);
  cleanup.mock.restore();

  const path = '/incidents/' + first._id;
  const updated = await request(path, 'PATCH', { status: 'investigating', title: 'Changed title' });
  assert.equal(updated.code, 200);
  await Promise.all([recoverPendingIncidents(), recoverPendingIncidents()]);
  assert.deepEqual((await request(path)).body, updated.body);
  assert.equal(await Incident.countDocuments({ serviceId }), 1);
  assert.equal((await readService(serviceId)).pendingIncident, undefined);

  const barrier = pauseReservation(t, true);
  const create = request('/incidents', 'POST', { serviceId, title: 'Second incident' });
  try {
    const second = await barrier.reached(create);
    await finishPendingIncident(first.serviceId, first);
    assert.deepEqual((await readService(serviceId)).pendingIncident, second);
    assert.deepEqual((await request(path)).body, updated.body);
  } finally {
    barrier.release();
    await create;
  }
  assert.equal((await create).code, 201);
  assert.equal(await Incident.countDocuments({ serviceId }), 2);
  assert.equal((await readService(serviceId)).pendingIncident, undefined);
});
