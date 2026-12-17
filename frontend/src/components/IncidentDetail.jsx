import { dateLabel, nextStatuses } from '../incidents.js'

export default function IncidentDetail({ incident, serviceName, busy, onEdit, onStatus, onArchive }) {
  return (
    <article className="incident-detail">
      <div className="section-head">
        <div>
          <h2>{incident.title}</h2>
          <p className="muted break">{serviceName}</p>
        </div>
        <span className={`badge ${incident.status}`}>{incident.status}</span>
      </div>
      {incident.archivedAt && <p className="archive-banner">Archived on {dateLabel(incident.archivedAt)}</p>}
      <p className="description">{incident.description || 'No description provided.'}</p>
      <dl className="facts">
        <div><dt>Severity</dt><dd className="capitalize">{incident.severity}</dd></div>
        <div><dt>Assignee</dt><dd>{incident.assignee || 'Unassigned'}</dd></div>
        <div><dt>Created</dt><dd>{dateLabel(incident.createdAt)}</dd></div>
        <div><dt>Updated</dt><dd>{dateLabel(incident.updatedAt)}</dd></div>
        <div><dt>Resolved</dt><dd>{dateLabel(incident.resolvedAt)}</dd></div>
      </dl>
      {!incident.archivedAt && <div className="actions detail-actions">
        <button disabled={busy} onClick={onEdit}>Edit incident</button>
        {nextStatuses(incident).map(status => (
          <button key={status} disabled={busy} onClick={() => onStatus(status)}>
            {status === 'resolved' ? 'Resolve' : 'Investigate'}
          </button>
        ))}
        <button className="danger" disabled={busy} onClick={onArchive}>Archive incident</button>
      </div>}
      <h3>Status history</h3>
      <ol className="history">
        {[...incident.statusHistory].reverse().map((entry, index) => (
          <li key={entry.changedAt + index}>
            <strong>{entry.fromStatus ? `${entry.fromStatus} to ${entry.toStatus}` : `Created as ${entry.toStatus}`}</strong>
            <time dateTime={entry.changedAt}>{dateLabel(entry.changedAt)}</time>
          </li>
        ))}
      </ol>
    </article>
  )
}
