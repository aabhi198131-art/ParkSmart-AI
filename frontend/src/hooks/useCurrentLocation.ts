import { useCallback, useSyncExternalStore } from 'react'
import { haversineKm } from '../utils/geo'
import { DEFAULT_DESTINATION } from './useDestination'
import type { Destination } from '../types'

/**
 * Browser geolocation for the driver portal (free, on-device: no external geocoding API).
 *
 * The demo facilities are all in central Hassan (see config/city.ts), so a real position far from them would only
 * produce results hundreds of kilometres away. Positions within COVERAGE_KM of the nearest demo
 * facility are used as the search point; positions further away are reported honestly and the
 * search falls back to the default destination.
 */
export const CURRENT_LOCATION_NAME = 'My current location'
export const COVERAGE_KM = 15

export type GeoStatus = 'idle' | 'locating' | 'located' | 'outside' | 'denied' | 'unavailable' | 'error'

export interface GeoState {
  status: GeoStatus
  latitude?: number
  longitude?: number
  accuracyM?: number
  nearestKm?: number
  at?: number
}

const SESSION_KEY = 'ps-geo-state'
let state: GeoState = (() => {
  try { return { ...(JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? '') as GeoState) } } catch { return { status: 'idle' } }
})()
if (state.status === 'locating') state = { status: 'idle' }
const listeners = new Set<() => void>()

function setState(next: GeoState) {
  state = next
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(next))
  listeners.forEach((l) => l())
}

export function resetGeoState() {
  sessionStorage.removeItem(SESSION_KEY)
  state = { status: 'idle' }
  listeners.forEach((l) => l())
}

/** Ask the browser for the current position and decide whether it is inside the demo coverage area. */
export function requestLocation(
  facilities: { latitude: number; longitude: number }[],
  choose: (d: Destination) => void,
): void {
  if (state.status === 'locating') return
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    setState({ status: 'unavailable' })
    return
  }
  setState({ ...state, status: 'locating' })
  navigator.geolocation.getCurrentPosition(
    (p) => {
      const { latitude, longitude, accuracy } = p.coords
      const nearestKm = facilities.length
        ? Math.min(...facilities.map((f) => haversineKm(latitude, longitude, f.latitude, f.longitude)))
        : undefined
      const inside = nearestKm === undefined || nearestKm <= COVERAGE_KM
      setState({ status: inside ? 'located' : 'outside', latitude, longitude, accuracyM: Math.round(accuracy), nearestKm, at: Date.now() })
      choose(inside ? { name: CURRENT_LOCATION_NAME, latitude, longitude } : DEFAULT_DESTINATION)
    },
    (err) => setState({ status: err.code === err.PERMISSION_DENIED ? 'denied' : 'error', at: Date.now() }),
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
  )
}

export function useCurrentLocation() {
  const geo = useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb) },
    () => state,
  )
  const locate = useCallback(requestLocation, [])
  return { geo, locate }
}
