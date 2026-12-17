export const statuses = ['open', 'investigating', 'resolved']
export const severities = ['low', 'medium', 'high', 'critical']

export function nextStatuses(incident) {
  if (incident.archivedAt) return []
  if (incident.status === 'open') return ['investigating', 'resolved']
  if (incident.status === 'investigating') return ['resolved']
  return []
}

export function dateLabel(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}
