import { useCallback, useEffect, useRef, useState } from 'react'
import sample from '../services/sample.json'
import { apiRequest } from '../services/api'

export type Dashboard = Omit<typeof sample, 'investigation' | 'stations'> & {
  stations: ((typeof sample.stations)[number] & {
    readings?: Record<string, number | null>
  })[]
  city?: string
  selected?: string
  evidence?: {
    score: number
    baseline: number
    effects: Record<string, number>
    reference_size: number
  } | null
  cities?: { name: string; lat: number; lng: number; state?: string }[]
  data_source?: string
  scenario?: string
  imputed?: { time: string; channel: string; available: boolean }[]
  investigation?: typeof sample.investigation | null
}

// Lists in this API have a common item shape and variable length.
function matches(value: unknown, example: unknown): boolean {
  if (Array.isArray(example))
    return (
      Array.isArray(value) && value.every((item) => matches(item, example[0]))
    )
  if (example && typeof example === 'object') {
    if (!value || typeof value !== 'object') return false
    return Object.entries(example).every(([key, field]) =>
      matches((value as Record<string, unknown>)[key], field),
    )
  }
  return typeof value === typeof example
}
const { investigation, ...dashboard } = sample
export type Station = Dashboard['stations'][number]
export type Alert = Dashboard['alerts'][number]

export function useDashboard(query: string, enabled: boolean) {
  const [data, setData] = useState<Dashboard>()
  const [source, setSource] = useState('Connecting')
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState('')
  const pending = useRef<AbortController | null>(null)
  const refresh = useCallback(
    async (manual = false) => {
      if (pending.current) return
      const request = new AbortController()
      pending.current = request
      setLoading(true)
      try {
        const result = await apiRequest<Dashboard>('api/dashboard?' + query, {
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(12000)]),
        })
        const next = result.data
        if (
          next.data_source !== 'simulation' ||
          !matches(next, dashboard) ||
          (next.investigation != null &&
            !matches(next.investigation, investigation))
        )
          throw Error('Invalid dashboard')
        if (request.signal.aborted) return
        setData(next)
        setSource('Connected')
        if (manual) setNotice('Dashboard updated')
      } catch {
        if (request.signal.aborted) return
        setData(
          (previous) => previous ?? { ...sample, data_source: 'simulation' },
        )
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
    },
    [query],
  )

  useEffect(() => {
    if (!enabled) return
    const start = setTimeout(() => refresh(), 0)
    const timer = setInterval(() => refresh(), 10000)
    return () => {
      clearTimeout(start)
      clearInterval(timer)
      pending.current?.abort()
      pending.current = null
    }
  }, [refresh, enabled])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 3200)
    return () => clearTimeout(timer)
  }, [notice])
  return { data, source, loading, notice, refresh }
}
