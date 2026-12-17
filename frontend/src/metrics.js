export function meanTimeToResolve(incidents) {
  let count = 0
  let total = 0
  for (const incident of incidents) {
    if (incident.status !== 'resolved' || incident.archivedAt || !incident.createdAt || !incident.resolvedAt) continue
    const elapsed = Date.parse(incident.resolvedAt) - Date.parse(incident.createdAt)
    if (!Number.isFinite(elapsed) || elapsed < 0) continue
    total += elapsed
    count += 1
  }
  return { count, milliseconds: count ? total / count : null }
}

export function formatDuration(milliseconds) {
  if (milliseconds === null) return 'Unavailable'
  if (milliseconds < 60000) return `${Math.round(milliseconds / 1000)} sec`
  const minutes = Math.round(milliseconds / 60000)
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} hr ${minutes % 60} min`
}
