import { useEffect, useState } from 'react'
import { api } from './api.js'

export function useResource(path, revision) {
  const [result, setResult] = useState(null)

  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    api(path, { signal: controller.signal }).then(
      data => {
        if (!controller.signal.aborted) setResult({ path, revision, data })
      },
      error => {
        if (!controller.signal.aborted) setResult({ path, revision, error })
      },
    )
    return () => controller.abort()
  }, [path, revision])

  if (!path) return {}
  if (result?.path !== path || result.revision !== revision) return { loading: true }
  return result
}
