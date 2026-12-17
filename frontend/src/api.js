const apiBase = (import.meta.env?.VITE_API_BASE_URL?.trim() || '').replace(/\/+$/, '')

export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function incidentQuery({ status, severity, serviceId, q }) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries({ status, severity, serviceId, q: q?.trim() })) {
    if (value) params.set(key, value)
  }
  const search = params.toString()
  return search ? '?' + search : ''
}

export async function api(path, { signal, method = 'GET', body } = {}, fetcher = fetch) {
  let response
  try {
    response = await fetcher(apiBase + '/api' + path, {
      signal,
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (error) {
    if (signal?.aborted || error.name === 'AbortError') throw error
    throw new ApiError(0, 'Cannot reach the OpsTrack API. Check that the backend is running.')
  }

  if (response.status === 204) return undefined
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    throw new ApiError(response.status, data?.error || `Request failed (${response.status}).`)
  }
  if (data === null) throw new ApiError(response.status, 'The OpsTrack API returned an invalid response.')
  return data
}
