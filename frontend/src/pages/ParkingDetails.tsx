import { useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowLeft, BatteryCharging, BrainCircuit, CalendarPlus, Clock, ExternalLink, MapPin, Timer, TrendingDown, TrendingUp, Minus } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ForecastChart } from '../components/charts'
import ParkingMap from '../components/ParkingMap'
import SlotGrid, { SlotLegend } from '../components/SlotGrid'
import { Badge, Card, DataNote, DemandBadge, ErrorState, PageHeader, Skeleton, StatCard } from '../components/ui'
import { api, errorMessage } from '../services/api'
import { useAuth } from '../context/AuthContext'
import { PORTAL_HOME } from '../context/portal'
import { directionsUrl, hhmm, inr } from '../utils/format'

export const TREND_ICON = { increasing: TrendingUp, decreasing: TrendingDown, stable: Minus }

export default function ParkingDetails() {
  const { portal } = useAuth()
  const isAdmin = portal === 'admin'
  const id = Number(useParams().id)
  const [travel, setTravel] = useState(20)
  const [vehicle, setVehicle] = useState<'car' | 'bike' | 'ev'>('car')
  const loc = useQuery({ queryKey: ['location', id], queryFn: () => api.location(id), refetchInterval: 15000 })
  const fc = useQuery({ queryKey: ['predict', id], queryFn: () => api.predict(id), refetchInterval: 30000 })
  const slots = useQuery({ queryKey: ['slots', id], queryFn: () => api.slots(id), refetchInterval: 10000 })
  const arrival = useQuery({ queryKey: ['arrival', id, travel, vehicle], queryFn: () => api.arrival({ location_id: id, travel_minutes: travel, vehicle_type: vehicle }) })

  if (loc.isError) return <ErrorState message={errorMessage(loc.error)} onRetry={loc.refetch} />
  if (loc.isLoading || !loc.data) return <div className="space-y-4"><Skeleton className="h-12 w-1/2" /><Skeleton className="h-64" /><Skeleton className="h-64" /></div>
  const l = loc.data
  const a = l.availability
  const TrendIcon = fc.data ? TREND_ICON[fc.data.trend] : Minus
  const risk = arrival.data

  return (
    <div className="space-y-6">
      <Link to={isAdmin ? '/admin/locations' : '/app/find'} className="inline-flex items-center gap-1 text-sm muted hover:text-slate-900 dark:hover:text-white"><ArrowLeft className="size-4" /> {isAdmin ? 'Back to parking locations' : 'Back to search'}</Link>
      <PageHeader title={l.name} subtitle={<span className="flex items-center gap-1"><MapPin className="size-3.5" />{l.address} · {l.city}</span>}
        actions={<>
          <a href={directionsUrl(l.latitude, l.longitude)} target="_blank" rel="noreferrer" className="btn btn-secondary"><ExternalLink className="size-4" /> Directions</a>
          {!isAdmin && <Link to={`/app/parking/${l.id}/book`} className={clsx('btn btn-primary', l.status !== 'active' && 'pointer-events-none opacity-50')}><CalendarPlus className="size-4" /> Select a slot</Link>}
        </>} />

      <div className="flex flex-wrap gap-2">
        {l.status !== 'active' ? <Badge className="bg-slate-200 text-slate-700">Currently {l.status}</Badge> : <DemandBadge level={a.demand_level} />}
        <Badge><Clock className="size-3" /> {hhmm(l.opening_time)}–{hhmm(l.closing_time)} {l.is_open_now ? '· open now' : '· closed now'}</Badge>
        {l.ev_charging && <Badge className="bg-cyan-50 text-cyan-700 ring-cyan-600/20 dark:bg-cyan-500/10 dark:text-cyan-300"><BatteryCharging className="size-3" /> {l.ev_slots} EV bays · charger {l.ev_charger_status}</Badge>}
        <Badge>Car {inr(l.hourly_price)}/h · Bike {inr(l.bike_hourly_price)}/h</Badge>
        {l.is_demo && <Badge className="bg-amber-50 text-amber-800 ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-300">Demo facility</Badge>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Available now" value={a.available} tone="emerald" hint={`of ${a.total} spaces`} />
        <StatCard label="Occupied" value={a.occupied} tone="red" hint={`${a.occupancy_pct}% occupancy incl. reserved`} />
        <StatCard label="Reserved" value={a.reserved} tone="blue" hint={`${a.disabled} disabled`} />
        <StatCard label="Expected trend" value={<span className="flex items-center gap-2 text-2xl capitalize"><TrendIcon className="size-6" />{fc.data?.trend ?? '…'}</span>} tone="amber" hint="next 60 minutes (ML)" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2" title={<span className="flex items-center gap-2"><BrainCircuit className="size-4 text-emerald-500" />AI availability prediction</span>}
          subtitle={fc.data ? `${fc.data.method === 'random_forest' ? 'RandomForest' : 'Baseline'} · ${fc.data.model_version}` : 'Loading…'}>
          {fc.data ? (
            <>
              <div className="mb-4 grid grid-cols-4 gap-2 text-center">
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-white/5"><p className="text-xs muted">Now</p><p className="text-2xl font-bold">{fc.data.current.available}</p><p className="text-[11px] muted">free</p></div>
                {fc.data.horizons.map((h) => (
                  <div key={h.minutes} className="rounded-xl bg-slate-50 p-3 dark:bg-white/5">
                    <p className="text-xs muted">+{h.minutes} min</p>
                    <p className="text-2xl font-bold">{h.predicted_available}</p>
                    <p className="text-[11px] muted">free · ±{h.uncertainty_spaces}</p>
                  </div>
                ))}
              </div>
              <ForecastChart recent={fc.data.recent} current={fc.data.current.occupancy_pct} horizons={fc.data.horizons} capacity={fc.data.current.capacity} />
              <p className="mt-3 rounded-xl bg-sky-50 p-3 text-sm text-sky-900 dark:bg-sky-500/10 dark:text-sky-200">{fc.data.explanation}</p>
              <div className="mt-2"><DataNote kind="estimate">{fc.data.disclaimer}</DataNote></div>
            </>
          ) : fc.isError ? <ErrorState message={errorMessage(fc.error)} onRetry={fc.refetch} /> : <Skeleton className="h-72" />}
        </Card>

        <div className="space-y-6">
          <Card title={<span className="flex items-center gap-2"><Timer className="size-4 text-sky-500" />Parking arrival intelligence</span>} subtitle="Will there be space when you get there?">
            <div className="space-y-3">
              <div className="flex gap-2">
                {(['car', 'bike', 'ev'] as const).filter((t) => l.vehicle_types.includes(t) || (t === 'ev' && l.vehicle_types.includes('car'))).map((t) => (
                  <button key={t} onClick={() => setVehicle(t)} className={clsx('btn btn-sm flex-1', vehicle === t ? 'btn-primary' : 'btn-secondary')}>{t.toUpperCase()}</button>
                ))}
              </div>
              <label className="block text-sm">
                <span className="flex justify-between"><span className="label">Arriving in</span><b>{travel} min</b></span>
                <input type="range" min={0} max={120} step={5} value={travel} onChange={(e) => setTravel(Number(e.target.value))} className="w-full accent-emerald-500" />
              </label>
              {risk && (
                <div className={clsx('rounded-xl p-3 text-sm', risk.risk_level === 'low' ? 'bg-emerald-50 dark:bg-emerald-500/10' : risk.risk_level === 'medium' ? 'bg-amber-50 dark:bg-amber-500/10' : 'bg-red-50 dark:bg-red-500/10')}>
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-bold">{risk.expected_free_at_arrival}</span>
                    <Badge className={risk.risk_level === 'low' ? 'bg-emerald-100 text-emerald-800' : risk.risk_level === 'medium' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800'}>
                      {risk.risk_level} risk · {(risk.probability_full * 100).toFixed(0)}% full
                    </Badge>
                  </div>
                  <p className="text-xs muted">expected free {vehicle} spaces at arrival</p>
                  <p className="mt-2 text-xs leading-relaxed">{risk.explanation}</p>
                  {risk.alternative && <Link to={`${PORTAL_HOME[portal]}/parking/${risk.alternative.location_id}`} className="mt-2 inline-block text-xs font-semibold text-sky-700 underline dark:text-emerald-300">View alternative: {risk.alternative.name}</Link>}
                </div>
              )}
              <DataNote kind="estimate">Estimate only – no live traffic source is used.</DataNote>
            </div>
          </Card>
          <Card title="Location" padded={false}>
            <ParkingMap height={220} points={[{ id: l.id, name: l.name, latitude: l.latitude, longitude: l.longitude, available: a.available, total: a.total, hourly_price: l.hourly_price, demand_level: a.demand_level, status: l.status }]} />
          </Card>
        </div>
      </div>

      <Card title="Live slot layout" subtitle="Current status of every bay (database)" action={<SlotLegend />}>
        {slots.data ? <SlotGrid slots={slots.data} /> : <Skeleton className="h-40" />}
      </Card>
    </div>
  )
}
