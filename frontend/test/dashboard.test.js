import assert from 'node:assert/strict'
import test from 'node:test'
import { api, incidentQuery } from '../src/api.js'
import { nextStatuses } from '../src/incidents.js'
import { formatDuration, meanTimeToResolve } from '../src/metrics.js'

test('MTTR uses valid resolution intervals from the supplied unarchived incidents', () => {
  const createdAt = '2026-10-01T00:00:00Z'
  const resolved = { status: 'resolved', createdAt, resolvedAt: '2026-10-01T00:30:00Z' }
  const slower = { ...resolved, resolvedAt: '2026-10-01T01:30:00Z' }
  const excluded = [
    { ...resolved, status: 'open' },
    { ...resolved, archivedAt: '2026-10-02T00:00:00Z' },
    { ...resolved, resolvedAt: null },
    { ...resolved, resolvedAt: 'broken' },
    { ...resolved, resolvedAt: '2026-09-01T00:00:00Z' },
  ]

  assert.deepEqual(meanTimeToResolve([resolved, slower, ...excluded]), { count: 2, milliseconds: 3600000 })
  assert.deepEqual(meanTimeToResolve(excluded), { count: 0, milliseconds: null })
  assert.equal(formatDuration(null), 'Unavailable')
  assert.equal(formatDuration(1800000), '30 min')
})

test('incident query omits empty filters and encodes a literal title search', () => {
  assert.equal(incidentQuery({ status: '', q: '   ' }), '')
  const params = new URLSearchParams(incidentQuery({
    status: 'open', severity: 'critical', serviceId: 'service-id', q: ' DB [A]+ & cache ',
  }))
  assert.deepEqual(Object.fromEntries(params), {
    status: 'open', severity: 'critical', serviceId: 'service-id', q: 'DB [A]+ & cache',
  })
})

test('incident actions match the API transition and archive rules', () => {
  assert.deepEqual(nextStatuses({ status: 'open' }), ['investigating', 'resolved'])
  assert.deepEqual(nextStatuses({ status: 'investigating' }), ['resolved'])
  assert.deepEqual(nextStatuses({ status: 'resolved' }), [])
  assert.deepEqual(nextStatuses({ status: 'open', archivedAt: '2026-10-01' }), [])
})

test('API client sends JSON and accepts an empty archive response', async () => {
  const response = await api('/incidents/abc', { method: 'PATCH', body: { assignee: null } }, async (url, options) => {
    assert.equal(url, '/api/incidents/abc')
    assert.equal(options.method, 'PATCH')
    assert.equal(options.headers['Content-Type'], 'application/json')
    assert.equal(options.body, '{"assignee":null}')
    return Response.json({ assignee: null })
  })
  assert.deepEqual(response, { assignee: null })
  assert.equal(await api('/incidents/abc', { method: 'DELETE' }, async () => new Response(null, { status: 204 })), undefined)
})

test('API client exposes conflicts, connection failures, and aborts', async () => {
  await assert.rejects(api('/incidents/id', {}, async () => Response.json({
    error: 'Incident is archived',
  }, { status: 409 })), { status: 409, message: 'Incident is archived' })
  await assert.rejects(api('/health', {}, async () => { throw new Error('fetch failed') }), { status: 0 })
  await assert.rejects(api('/health', {}, async () => new Response('unexpected')), { status: 200 })
  const error = new DOMException('Cancelled', 'AbortError')
  await assert.rejects(api('/health', {}, async () => { throw error }), { name: 'AbortError' })
})
