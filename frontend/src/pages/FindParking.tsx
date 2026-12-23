import { useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { BatteryCharging, Bike, Car, Coins, LayoutGrid, Map as MapIcon, Navigation, RotateCcw, SearchX, Sparkles, TrendingUp } from 'lucide-react'
import { useMemo, useState } from 'react'
import DestinationPicker from '../components/DestinationPicker'
import LocationBanner, { useAutoLocate } from '../components/LocationBanner'
import ParkingCard from '../components/ParkingCard'
import ParkingMap from '../components/ParkingMap'
import { DataNote, EmptyState, ErrorState, Field, PageHeader, SkeletonCards, Tabs } from '../components/ui'
import { CURRENT_LOCATION_NAME } from '../hooks/useCurrentLocation'
import { useDestination } from '../hooks/useDestination'
import { api, errorMessage } from '../services/api'
import { isoDate, toHHMM } from '../utils/format'

const DEFAULTS = { q: '', vehicle_type: '', sort: 'distance', max_price: '', max_distance: '', ev: false, available_only: false }

export default function FindParking() {
  const { dest, choose } = useDestination()
  useAutoLocate()
  const now = new Date()
  const start = new Date(Math.ceil(now.getTime() / (15 * 60000)) * 15 * 60000)
  const [f, setF] = useState(DEFAULTS)
  const [when, setWhen] = useState({ date: isoDate(), start: toHHMM(start), end: toHHMM(new Date(start.getTime() + 2 * 3600000)) })
  const [view, setView] = useState<'list' | 'map'>('list')
  const [selected, setSelected] = useState<number | null>(null)

  const params = useMemo(() => ({
    lat: dest.latitude, lng: dest.longitude, q: f.q || undefined, vehicle_type: f.vehicle_type || undefined, sort: f.sort,
    max_price: f.max_price ? Number(f.max_price) : undefined, max_distance: f.max_distance ? Number(f.max_distance) : undefined,
    ev: f.ev || undefined, available_only: f.available_only || undefined, with_predictions: true,
  }), [dest, f])
  const res = useQuery({ queryKey: ['locations', params], queryFn: () => api.locations(params), refetchInterval: 15000 })
  const items = res.data?.items ?? []
  const set = <K extends keyof typeof DEFAULTS>(k: K, v: (typeof DEFAULTS)[K]) => setF((x) => ({ ...x, [k]: v }))
  const dirty = JSON.stringify(f) !== JSON.stringify(DEFAULTS)
  const bookQuery = `?date=${when.date}&start=${when.start}&end=${when.end}${f.vehicle_type ? `&vehicle=${f.vehicle_type}` : ''}`

  const chips = [
    { key: 'nearest', label: 'Nearest', icon: Navigation, active: f.sort === 'distance', on: () => set('sort', 'distance') },
    { key: 'cheapest', label: 'Cheapest', icon: Coins, active: f.sort === 'price', on: () => set('sort', 'price') },
    { key: 'avail', label: 'Max availability', icon: TrendingUp, active: f.sort === 'availability', on: () => set('sort', 'availability') },
    { key: 'ai', label: 'Best AI match', icon: Sparkles, active: f.sort === 'score', on: () => set('sort', 'score') },
    { key: 'ev', label: 'EV charging', icon: BatteryCharging, active: f.ev, on: () => set('ev', !f.ev) },
    { key: 'car', label: 'Car', icon: Car, active: f.vehicle_type === 'car', on: () => set('vehicle_type', f.vehicle_type === 'car' ? '' : 'car') },
    { key: 'bike', label: 'Bike', icon: Bike, active: f.vehicle_type === 'bike', on: () => set('vehicle_type', f.vehicle_type === 'bike' ? '' : 'bike') },
  ]

  return (
    <div className="space-y-5">
      <PageHeader title="Find Parking" subtitle="Parking near your current location, or any destination you pick."
        actions={<Tabs value={view} onChange={setView} tabs={[{ value: 'list', label: <span className="flex items-center gap-1.5"><LayoutGrid className="size-4" />List</span> }, { value: 'map', label: <span className="flex items-center gap-1.5"><MapIcon className="size-4" />Map</span> }]} />} />

      <LocationBanner />

      <div className="card space-y-4 p-5">
        <div className="grid gap-4 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr]">
          <div><span className="label">Destination</span><DestinationPicker compact /></div>
          <Field label="Parking location"><input className="input" placeholder="Facility name…" value={f.q} onChange={(e) => set('q', e.target.value)} /></Field>
          <Field label="Vehicle type">
            <select className="input" value={f.vehicle_type} onChange={(e) => set('vehicle_type', e.target.value)}>
              <option value="">Any</option><option value="car">Car</option><option value="bike">Bike</option><option value="ev">EV</option>
            </select>
          </Field>
          <Field label="Max price / hour (₹)"><input className="input" type="number" min={0} value={f.max_price} onChange={(e) => set('max_price', e.target.value)} placeholder="Any" /></Field>
          <Field label="Max distance (km)"><input className="input" type="number" min={0.5} step={0.5} value={f.max_distance} onChange={(e) => set('max_distance', e.target.value)} placeholder="Any" /></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-[1fr_1fr_1fr_2fr]">
          <Field label="Parking date"><input className="input" type="date" min={isoDate()} value={when.date} onChange={(e) => setWhen({ ...when, date: e.target.value })} /></Field>
          <Field label="Start time"><input className="input" type="time" step={900} value={when.start} onChange={(e) => setWhen({ ...when, start: e.target.value })} /></Field>
          <Field label="End time"><input className="input" type="time" step={900} value={when.end} onChange={(e) => setWhen({ ...when, end: e.target.value })} /></Field>
          <Field label="Sort by">
            <select className="input" value={f.sort} onChange={(e) => set('sort', e.target.value)}>
              <option value="distance">Distance (nearest first)</option>
              <option value="price">Price (lowest first)</option>
              <option value="availability">Availability (most free first)</option>
              <option value="score">AI recommendation score</option>
            </select>
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {chips.map((c) => (
            <button key={c.key} onClick={c.on} aria-pressed={c.active}
              className={clsx('inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                c.active ? 'border-sky-500 bg-sky-50 text-sky-700 dark:border-emerald-400 dark:bg-emerald-400/10 dark:text-emerald-300' : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5')}>
              <c.icon className="size-3.5" />{c.label}
            </button>
          ))}
          <label className="ml-1 inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={f.available_only} onChange={(e) => set('available_only', e.target.checked)} className="accent-emerald-500" /> Only with free spaces
          </label>
          {dirty && <button className="btn btn-ghost btn-sm ml-auto" onClick={() => setF(DEFAULTS)}><RotateCcw className="size-3.5" /> Clear filters</button>}
        </div>
      </div>

      <div className="flex items-center justify-between text-sm">
        <p className="muted">{res.isLoading ? 'Searching…' : `${res.data?.total ?? 0} facilities found near ${dest.name === CURRENT_LOCATION_NAME ? 'you' : dest.name}`}</p>
        <DataNote>Demo facilities · availability from the database</DataNote>
      </div>

      {res.isError ? <ErrorState message={errorMessage(res.error)} onRetry={res.refetch} /> : res.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"><SkeletonCards n={6} className="h-72" /></div>
      ) : items.length === 0 ? (
        <div className="card"><EmptyState icon={<SearchX className="size-6" />} title="No parking matches your filters" description="Try a larger distance, a higher price limit or a different vehicle type."
          action={<button className="btn btn-secondary" onClick={() => setF(DEFAULTS)}><RotateCcw className="size-4" /> Clear filters</button>} /></div>
      ) : view === 'map' ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
          <ParkingMap height={600} destination={[dest.latitude, dest.longitude]} destinationLabel={dest.name === CURRENT_LOCATION_NAME ? 'You are here' : dest.name} selectedId={selected} onSelect={setSelected}
            radiusKm={f.max_distance ? Number(f.max_distance) : undefined}
            recommendedId={f.sort === 'score' ? items[0]?.id : undefined}
            onMapClick={(lat, lng) => choose({ name: `Pinned point (${lat.toFixed(4)}, ${lng.toFixed(4)})`, latitude: lat, longitude: lng })}
            points={items.map((l) => ({ id: l.id, name: l.name, latitude: l.latitude, longitude: l.longitude, available: l.availability.available, total: l.availability.total, hourly_price: l.hourly_price, demand_level: l.availability.demand_level, status: l.status }))} />
          <div className="max-h-[600px] space-y-3 overflow-y-auto pr-1">
            {items.map((l) => <ParkingCard key={l.id} loc={l} selected={l.id === selected} onSelect={() => setSelected(l.id)} vehicleType={f.vehicle_type || undefined} bookSuffix={bookQuery} />)}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((l) => <ParkingCard key={l.id} loc={l} vehicleType={f.vehicle_type || undefined} bookSuffix={bookQuery} />)}
        </div>
      )}
    </div>
  )
}
