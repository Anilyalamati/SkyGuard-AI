import { useCallback, useEffect, useRef, useState } from 'react'
import sample from '../services/sample.json'
import { apiRequest } from '../services/api'

export type Dashboard = typeof sample
export type Station = Dashboard['stations'][number]
export type Alert = Dashboard['alerts'][number]

export function useDashboard() {
  const [data, setData] = useState<Dashboard>()
  const [source, setSource] = useState('Connecting')
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState('')
  const pending = useRef<AbortController | null>(null)
  const refresh = useCallback(async (manual = false) => {
    if (pending.current) return
    const request = new AbortController()
    pending.current = request
    setLoading(true)
    try {
      const result = await apiRequest<Dashboard>('api/dashboard', {
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(5000)]),
      })
      const next = result.data
      if (
        !next.summary ||
        !next.readings ||
        !next.investigation ||
        ![next.series, next.stations, next.alerts].every(Array.isArray)
      )
        throw Error('Invalid dashboard')
      setData(next)
      setSource('Connected')
      if (manual) setNotice('Dashboard updated')
    } catch {
      if (request.signal.aborted) return
      setData((previous) => previous ?? sample)
      setSource((previous) =>
        previous === 'Connecting' || previous === 'Demo snapshot'
          ? 'Demo snapshot'
          : 'Offline · saved data',
      )
      if (manual)
        setNotice('Server unavailable. Showing the last available snapshot.')
    } finally {
      if (pending.current === request) {
        pending.current = null
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    const start = setTimeout(() => refresh(), 0)
    const timer = setInterval(() => refresh(), 30000)
    return () => {
      clearTimeout(start)
      clearInterval(timer)
      pending.current?.abort()
      pending.current = null
    }
  }, [refresh])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 3200)
    return () => clearTimeout(timer)
  }, [notice])
  return { data, source, loading, notice, refresh }
}
