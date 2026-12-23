import { useCallback, useEffect, useState } from 'react'
import { DEMO_CITY } from '../config/city'
import type { Destination } from '../types'

// Stored per demo city, so a destination saved for another city is never reused.
const KEY = `ps-destination:${DEMO_CITY.id}`
const HISTORY_KEY = `ps-search-history:${DEMO_CITY.id}`
export const DEFAULT_DESTINATION: Destination = DEMO_CITY.defaultDestination

/** Destination shared across pages (persisted locally) + recent search history. */
export function useDestination() {
  const [dest, setDest] = useState<Destination>(() => {
    try { return JSON.parse(localStorage.getItem(KEY) ?? '') as Destination } catch { return DEFAULT_DESTINATION }
  })
  const [history, setHistory] = useState<Destination[]>(() => {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]') as Destination[] } catch { return [] }
  })
  useEffect(() => {
    const sync = () => {
      try { setDest(JSON.parse(localStorage.getItem(KEY) ?? '')) } catch { /* keep */ }
    }
    window.addEventListener('ps-destination', sync)
    return () => window.removeEventListener('ps-destination', sync)
  }, [])
  const choose = useCallback((d: Destination) => {
    localStorage.setItem(KEY, JSON.stringify(d))
    setDest(d)
    setHistory((h) => {
      const next = [d, ...h.filter((x) => x.name !== d.name)].slice(0, 6)
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
      return next
    })
    window.dispatchEvent(new Event('ps-destination'))
  }, [])
  const clearHistory = useCallback(() => {
    localStorage.removeItem(HISTORY_KEY)
    setHistory([])
  }, [])
  return { dest, choose, history, clearHistory }
}
