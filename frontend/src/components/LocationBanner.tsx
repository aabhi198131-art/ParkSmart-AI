import { useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { LocateFixed, LocateOff, MapPinned, RefreshCw } from 'lucide-react'
import { useEffect } from 'react'
import { Spinner } from './ui'
import { COVERAGE_KM, CURRENT_LOCATION_NAME, useCurrentLocation } from '../hooks/useCurrentLocation'
import { useDestination } from '../hooks/useDestination'
import { DEMO_CITY } from '../config/city'
import { api } from '../services/api'

const REFRESH_AFTER_MS = 2 * 60 * 1000

/** Facility coordinates used for the coverage check (served by the backend, cached). */
export function useFacilityPoints() {
  const q = useQuery({ queryKey: ['map-locations'], queryFn: api.mapLocations, staleTime: 5 * 60 * 1000 })
  return { points: q.data?.locations ?? [], ready: q.isSuccess || q.isError }
}

/**
 * Detects the driver's position automatically when a driver page opens: on the first visit of the
 * session, and again when the saved fix is older than two minutes and still in use. A destination
 * the driver picked by hand is never overwritten.
 */
export function useAutoLocate() {
  const { dest, choose } = useDestination()
  const { geo, locate } = useCurrentLocation()
  const { points, ready } = useFacilityPoints()
  useEffect(() => {
    if (!ready) return
    const stale = geo.status === 'located' && dest.name === CURRENT_LOCATION_NAME && Date.now() - (geo.at ?? 0) > REFRESH_AFTER_MS
    if (geo.status === 'idle' || stale) locate(points, choose)
    // Run once per page visit, after the facility list is known.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])
}

/** Street address of the driver's position via the backend's Geoapify proxy (only when a key is configured). */
function useCurrentAddress(lat: number | undefined, lng: number | undefined, wanted: boolean): string | null {
  const status = useQuery({ queryKey: ['geo-status'], queryFn: api.geoStatus, staleTime: 5 * 60 * 1000 })
  const rlat = lat === undefined ? undefined : Math.round(lat * 10000) / 10000
  const rlng = lng === undefined ? undefined : Math.round(lng * 10000) / 10000
  const q = useQuery({
    queryKey: ['geo-reverse', rlat, rlng],
    queryFn: () => api.geoReverse(rlat!, rlng!),
    enabled: wanted && !!status.data?.enabled && rlat !== undefined && rlng !== undefined,
    staleTime: Infinity,
    retry: false,
  })
  return q.data?.place.formatted ?? null
}

export default function LocationBanner() {
  const { dest, choose } = useDestination()
  const { geo, locate } = useCurrentLocation()
  const { points } = useFacilityPoints()
  const retry = () => locate(points, choose)
  const usingCurrent = dest.name === CURRENT_LOCATION_NAME
  const address = useCurrentAddress(geo.latitude, geo.longitude, geo.status === 'located' || geo.status === 'outside')

  let tone: 'ok' | 'info' | 'warn' = 'info'
  let icon = <MapPinned className="size-4 shrink-0" />
  let text: React.ReactNode
  let action: React.ReactNode = null

  switch (geo.status) {
    case 'idle':
    case 'locating':
      icon = <Spinner className="size-4 shrink-0" />
      text = 'Detecting your current location…'
      break
    case 'located':
      if (usingCurrent) {
        tone = 'ok'
        icon = <LocateFixed className="size-4 shrink-0" />
        text = <>Showing parking near <b>your current location</b>{address ? <>: {address}</> : ''}{geo.accuracyM ? ` (accurate to about ${geo.accuracyM.toLocaleString()} m)` : ''}.</>
        action = <button className="btn btn-ghost btn-sm" onClick={retry}><RefreshCw className="size-3.5" /> Refresh</button>
      } else {
        text = <>Searching around <b>{dest.name}</b>, the destination you picked.</>
        action = <button className="btn btn-ghost btn-sm" onClick={retry}><LocateFixed className="size-3.5" /> Use my location</button>
      }
      break
    case 'outside':
      tone = 'warn'
      text = <>Your location{address ? <> ({address})</> : ''} is about <b>{Math.round(geo.nearestKm ?? 0).toLocaleString()} km</b> from the nearest demo facility. The demo only covers {DEMO_CITY.name} (within {COVERAGE_KM} km of its facilities), so you're seeing parking around <b>{dest.name}</b> instead.</>
      action = <button className="btn btn-ghost btn-sm" onClick={retry}><RefreshCw className="size-3.5" /> Check again</button>
      break
    case 'denied':
      tone = 'warn'
      icon = <LocateOff className="size-4 shrink-0" />
      text = <>Location access was blocked, so you're seeing parking around <b>{dest.name}</b>. To use your position, allow location for this site in your browser, then try again.</>
      action = <button className="btn btn-ghost btn-sm" onClick={retry}><RefreshCw className="size-3.5" /> Try again</button>
      break
    default:
      tone = 'warn'
      icon = <LocateOff className="size-4 shrink-0" />
      text = <>Your location couldn't be detected{geo.status === 'unavailable' ? ' in this browser' : ''}, so you're seeing parking around <b>{dest.name}</b>.</>
      action = geo.status === 'error' ? <button className="btn btn-ghost btn-sm" onClick={retry}><RefreshCw className="size-3.5" /> Try again</button> : null
  }

  return (
    <div role="status" className={clsx('flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-3 py-2 text-sm',
      tone === 'ok' && 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-200',
      tone === 'info' && 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-400/20 dark:bg-sky-400/10 dark:text-sky-200',
      tone === 'warn' && 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-200')}>
      {icon}
      <p className="min-w-0 flex-1">{text}</p>
      {action}
    </div>
  )
}
