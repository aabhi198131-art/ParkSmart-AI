import { useQuery } from '@tanstack/react-query'
import { Globe2, History, LocateFixed, MapPin, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Spinner } from './ui'
import { useFacilityPoints } from './LocationBanner'
import { useCurrentLocation } from '../hooks/useCurrentLocation'
import { useDestination } from '../hooks/useDestination'
import { DEMO_CITY } from '../config/city'
import { api, errorMessage } from '../services/api'

/**
 * Destination search: built-in demo landmarks, plus real address search through the backend's
 * Geoapify proxy when PARKSMART_GEOAPIFY_API_KEY is configured, plus browser geolocation.
 */
export default function DestinationPicker({ compact }: { compact?: boolean }) {
  const { dest, choose, history, clearHistory } = useDestination()
  const { data } = useQuery({ queryKey: ['destinations'], queryFn: api.destinations, staleTime: Infinity })
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const matches = useMemo(
    () => (data?.destinations ?? []).filter((d) => d.name.toLowerCase().includes(q.toLowerCase())).slice(0, 8),
    [data, q],
  )
  const geoStatus = useQuery({ queryKey: ['geo-status'], queryFn: api.geoStatus, staleTime: 5 * 60 * 1000 })
  const geoOn = !!geoStatus.data?.enabled
  const [debounced, setDebounced] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 350)
    return () => clearTimeout(t)
  }, [q])
  const addresses = useQuery({
    queryKey: ['geo-autocomplete', debounced, dest.latitude.toFixed(2), dest.longitude.toFixed(2)],
    queryFn: () => api.geoAutocomplete(debounced, dest.latitude, dest.longitude),
    enabled: geoOn && debounced.length >= 3,
    staleTime: 10 * 60 * 1000,
    retry: false,
  })

  const { locate } = useCurrentLocation()
  const { points } = useFacilityPoints()
  const useMyLocation = () => locate(points, choose)

  return (
    <div className="relative">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <MapPin className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-sky-500" />
          <input
            className="input pl-9"
            placeholder={`Destination: ${dest.name}`}
            value={q}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onChange={(e) => { setQ(e.target.value); setOpen(true) }}
            aria-label="Destination"
          />
        </div>
        <button className="btn btn-secondary" onClick={useMyLocation} title="Use my current location" aria-label="Use my location"><LocateFixed className="size-4" /></button>
      </div>
      {!compact && <p className="mt-1.5 text-xs muted">Going to <b className="text-slate-700 dark:text-slate-200">{dest.name}</b> · or click anywhere on the map to set a destination</p>}
      {open && (
        <div className="absolute z-[600] mt-1 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-white/10 dark:bg-navy-900">
          {history.length > 0 && !q && (
            <div className="border-b border-slate-100 p-2 dark:border-white/5">
              <div className="flex items-center justify-between px-2 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Recent searches <button onMouseDown={(e) => { e.preventDefault(); clearHistory() }} className="hover:text-slate-600"><X className="size-3" /></button>
              </div>
              {history.map((h) => (
                <button key={h.name + h.latitude} onMouseDown={() => { choose(h); setQ('') }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-white/5">
                  <History className="size-3.5 text-slate-400" />{h.name}
                </button>
              ))}
            </div>
          )}
          <div className="max-h-64 overflow-y-auto p-2">
            {matches.length > 0 && geoOn && q && <p className="px-2 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">Demo landmarks</p>}
            {matches.map((d) => (
              <button key={d.name} onMouseDown={() => { choose(d); setQ('') }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-white/5">
                <MapPin className="size-3.5 text-sky-500" />{d.name}
              </button>
            ))}
            {geoOn && q.trim().length >= 3 && (
              <div className="mt-1 border-t border-slate-100 pt-1 dark:border-white/5">
                <p className="flex items-center gap-1.5 px-2 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                  Addresses {(addresses.isFetching || debounced !== q.trim()) && <Spinner className="size-3" />}
                </p>
                {addresses.isError && <p className="px-2 py-1 text-xs text-red-600 dark:text-red-300">{errorMessage(addresses.error)}</p>}
                {addresses.isSuccess && addresses.data.results.length === 0 && debounced === q.trim() && <p className="px-2 py-1 text-sm muted">No address found.</p>}
                {addresses.data?.results.map((a) => (
                  <button key={`${a.latitude},${a.longitude},${a.formatted}`} onMouseDown={() => { choose({ name: a.name || a.formatted, latitude: a.latitude, longitude: a.longitude }); setQ('') }}
                    className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-white/5">
                    <Globe2 className="mt-0.5 size-3.5 shrink-0 text-emerald-500" />
                    <span className="min-w-0"><span className="block truncate">{a.name}</span><span className="block truncate text-[11px] muted">{a.address}</span></span>
                  </button>
                ))}
              </div>
            )}
            {matches.length === 0 && !(geoOn && q.trim().length >= 3) && (
              <p className="px-2 py-2 text-sm muted">{geoOn ? 'Type at least 3 characters to search addresses.' : 'No matching landmark. Click on the map to set a custom point.'}</p>
            )}
          </div>
          <p className="border-t border-slate-100 px-3 py-1.5 text-[10px] muted dark:border-white/5">{geoOn ? 'Address search powered by Geoapify · © OpenStreetMap contributors' : `${DEMO_CITY.name} landmarks · © OpenStreetMap contributors`}</p>
        </div>
      )}
    </div>
  )
}
