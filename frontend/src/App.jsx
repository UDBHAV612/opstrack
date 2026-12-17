import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { api, incidentQuery } from './api.js'
import Editor from './components/Editor.jsx'
import IncidentDetail from './components/IncidentDetail.jsx'
import { dateLabel, severities, statuses } from './incidents.js'
import { formatDuration, meanTimeToResolve } from './metrics.js'
import { useResource } from './useResource.js'
import './App.css'

const emptyFilters = { status: '', severity: '', serviceId: '' }

function subscribeToPage(listener) {
  window.addEventListener('hashchange', listener)
  return () => window.removeEventListener('hashchange', listener)
}

function currentPage() {
  return window.location.hash.slice(1)
}

function ResourceMessage({ resource, label, onRetry }) {
  if (resource.loading) return <p className="state" role="status">Loading {label}…</p>
  if (resource.error) return (
    <div className="state error" role="alert">
      <p>{resource.error.message}</p>
      <button onClick={onRetry}>Retry {label}</button>
    </div>
  )
  return null
}

function Metrics({ incidents }) {
  const mttr = meanTimeToResolve(incidents)
  return (
    <section className="metrics" aria-label="Incident metrics">
      <div><h2>Matching incidents</h2><strong>{incidents.length}</strong></div>
      <div><h2>Open or investigating</h2><strong>{incidents.filter(item => item.status !== 'resolved').length}</strong></div>
      <div className="mttr">
        <h2>Mean time to resolve (MTTR)</h2>
        <strong>{formatDuration(mttr.milliseconds)}</strong>
        <p>{mttr.count} with valid timestamps. Scope is resolved, unarchived incidents in the current filtered results.</p>
        <p>Measured from creation to first resolution.</p>
      </div>
    </section>
  )
}

function IncidentList({ incidents, selectedId, serviceName }) {
  if (!incidents.length) return <p className="state">No incidents match this view.</p>
  return (
    <ul className="incident-list">
      {incidents.map(incident => (
        <li key={incident._id}>
          <a href={`#incident=${encodeURIComponent(incident._id)}`} aria-current={selectedId === incident._id ? 'true' : undefined}>
            <div className="incident-name">
              <strong>{incident.title}</strong>
              <span>{serviceName(incident.serviceId)} · {dateLabel(incident.createdAt)}</span>
            </div>
            <span className={`badge ${incident.severity}`}>{incident.severity}</span>
            <span className={`badge ${incident.status}`}>{incident.status}</span>
          </a>
        </li>
      ))}
    </ul>
  )
}

export default function App() {
  const page = useSyncExternalStore(subscribeToPage, currentPage)
  const showServices = page === 'services'
  const selectedId = page.startsWith('incident=') ? new URLSearchParams(page).get('incident') : null
  const [revision, setRevision] = useState(0)
  const [filters, setFilters] = useState(emptyFilters)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [editor, setEditor] = useState(null)
  const [busy, setBusy] = useState(false)
  const submitting = useRef(false)
  const detailPanel = useRef(null)
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 250)
    return () => clearTimeout(timer)
  }, [search])

  useEffect(() => {
    if (selectedId) detailPanel.current?.focus()
  }, [selectedId])

  const health = useResource('/health', revision)
  const serviceList = useResource('/services', revision)
  const query = incidentQuery({ ...filters, q: debouncedSearch })
  const allIncidents = useResource(showServices ? null : '/incidents', revision)
  const matches = useResource(showServices || !query ? null : '/incidents' + query, revision)
  const incidents = query ? matches : allIncidents
  const incidentPath = selectedId ? '/incidents/' + encodeURIComponent(selectedId) : null
  const detail = useResource(incidentPath, revision)

  const services = serviceList.data ?? []
  const serviceNames = new Map(services.map(service => [service._id, service.name]))
  const serviceIds = new Set([
    ...serviceNames.keys(),
    ...(allIncidents.data ?? []).map(incident => incident.serviceId),
    ...[filters.serviceId, detail.data?.serviceId].filter(Boolean),
  ])
  const serviceName = id => serviceNames.get(id) || id
  const refresh = () => setRevision(value => value + 1)

  function openEditor(opener, kind, record) {
    setActionError('')
    setNotice('')
    setEditor({ opener, kind, record })
  }

  async function mutate(path, options, message, onSuccess) {
    if (submitting.current) return
    submitting.current = true
    setBusy(true)
    setActionError('')
    setNotice('')
    try {
      const data = await api(path, options)
      onSuccess?.(data)
      setNotice(message)
      refresh()
    } catch (error) {
      setActionError(error.message)
      if (error.status === 409) refresh()
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  function save(body) {
    const resource = editor.kind === 'incident' ? '/incidents' : '/services'
    const record = editor.record
    const path = record ? resource + '/' + encodeURIComponent(record._id) : resource
    mutate(path, { method: record ? 'PATCH' : 'POST', body }, record ? 'Changes saved.' : `New ${editor.kind} created.`, data => {
      setEditor(null)
      if (editor.kind === 'incident') window.location.hash = 'incident=' + encodeURIComponent(data._id)
    })
  }

  function deleteService(service) {
    if (window.confirm(`Delete "${service.name}"? Its incidents will keep their history.`)) {
      mutate('/services/' + encodeURIComponent(service._id), { method: 'DELETE' }, 'Service deleted.')
    }
  }

  function archiveIncident() {
    if (window.confirm(`Archive "${detail.data.title}"? It will leave the incident list and remain readable by link.`)) {
      mutate(incidentPath, { method: 'DELETE' }, 'Incident archived.')
    }
  }

  function changeFilter(event) {
    setFilters({ ...filters, [event.target.name]: event.target.value })
  }

  function clearFilters() {
    setFilters(emptyFilters)
    setSearch('')
    setDebouncedSearch('')
  }

  return (
    <div className="workspace">
      <aside className="sidebar">
        <a className="brand" href="#incidents"><span aria-hidden="true" />OpsTrack</a>
        <nav aria-label="Workspace">
          <a href="#incidents" aria-current={!showServices ? 'page' : undefined}>Incidents</a>
          <a href="#services" aria-current={showServices ? 'page' : undefined}>Services</a>
        </nav>
        <div className="api-status" role="status">
          <span className={health.data?.status === 'ok' ? 'connected' : ''} aria-hidden="true" />
          {health.loading ? 'Checking API' : health.data?.status === 'ok' ? 'API connected' : 'API unavailable'}
        </div>
      </aside>

      <main className="main">
        <header className="page-head">
          <h1>{showServices ? 'Services' : 'Incidents'}</h1>
          {showServices ? (
            <button className="primary" disabled={busy} onClick={event => openEditor(event.currentTarget, 'service')}>New service</button>
          ) : (
            <button className="primary" disabled={busy || !services.length} onClick={event => openEditor(event.currentTarget, 'incident')}>New incident</button>
          )}
        </header>
        {notice && <p className="notice" role="status">{notice}</p>}
        {!editor && actionError && <p className="error notice" role="alert">{actionError}</p>}

        {showServices ? (
          <section aria-label="Active services" className="panel">
            <ResourceMessage resource={serviceList} label="services" onRetry={refresh} />
            {serviceList.data && !services.length && <p className="state">Create a service to start tracking incidents.</p>}
            {!!services.length && <ul className="service-list">
              {services.map(service => <li key={service._id}>
                <div className="break"><h2>{service.name}</h2><p className="muted">{service.description || 'No description provided.'}</p></div>
                <div className="actions">
                  <button disabled={busy} onClick={event => openEditor(event.currentTarget, 'service', service)}>Edit</button>
                  <button className="danger" disabled={busy} onClick={() => deleteService(service)}>Delete</button>
                </div>
              </li>)}
            </ul>}
          </section>
        ) : (
          <>
            {serviceList.data && !services.length && <p className="notice">Create a <a href="#services">service</a> before adding an incident.</p>}
            {serviceList.error && <ResourceMessage resource={serviceList} label="services" onRetry={refresh} />}
            {incidents.data && <Metrics incidents={incidents.data} />}

            <section className="panel" aria-labelledby="incident-list-title">
              <div className="section-head filter-title"><h2 id="incident-list-title">Incident queue</h2></div>
              <div className="filters">
                <label>Title search<input type="search" maxLength={120} value={search} onChange={event => setSearch(event.target.value)} placeholder="Search titles" /></label>
                <label>Status<select name="status" value={filters.status} onChange={changeFilter}>
                  <option value="">All statuses</option>
                  {statuses.map(status => <option key={status}>{status}</option>)}
                </select></label>
                <label>Severity<select name="severity" value={filters.severity} onChange={changeFilter}>
                  <option value="">All severities</option>
                  {severities.map(severity => <option key={severity}>{severity}</option>)}
                </select></label>
                <label>Service<select name="serviceId" value={filters.serviceId} onChange={changeFilter}>
                  <option value="">All services</option>
                  {[...serviceIds].map(id => <option key={id} value={id}>{serviceName(id)}</option>)}
                </select></label>
                <button onClick={clearFilters} disabled={!search && !query}>Clear filters</button>
              </div>
              <ResourceMessage resource={incidents} label="incidents" onRetry={refresh} />
              {incidents.data && <IncidentList
                incidents={[...incidents.data].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))}
                selectedId={selectedId} serviceName={serviceName}
              />}
            </section>

            {incidentPath && <section ref={detailPanel} tabIndex={-1} className="panel detail-panel" aria-label="Incident detail">
              <div className="detail-nav"><a href="#incidents">Close detail</a></div>
              <ResourceMessage resource={detail} label="incident details" onRetry={refresh} />
              {detail.data && <IncidentDetail incident={detail.data} serviceName={serviceName(detail.data.serviceId)}
                busy={busy} onEdit={event => openEditor(event.currentTarget, 'incident', detail.data)} onArchive={archiveIncident}
                onStatus={status => mutate(incidentPath, { method: 'PATCH', body: { status } }, 'Status updated.')}
              />}
            </section>}
          </>
        )}
      </main>

      {editor && <Editor kind={editor.kind} record={editor.record} opener={editor.opener} services={services} busy={busy}
        error={actionError} onClose={() => { setEditor(null); setActionError('') }} onSave={save}
      />}
    </div>
  )
}
