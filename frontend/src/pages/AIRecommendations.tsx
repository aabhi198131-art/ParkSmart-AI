import { useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { BatteryCharging, Crown, Info, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import DestinationPicker from '../components/DestinationPicker'
import ParkingMap from '../components/ParkingMap'
import { Badge, Card, DataNote, DemandBadge, EmptyState, ErrorState, Field, PageHeader, SkeletonCards } from '../components/ui'
import { useDestination } from '../hooks/useDestination'
import { useAuth } from '../context/AuthContext'
import { PORTAL_HOME } from '../context/portal'
import { api, errorMessage } from '../services/api'
import type { Recommendation } from '../types'
import { inr } from '../utils/format'

const WEIGHT_COLORS = { availability: '#257de0', distance: '#f47230', price: '#00b894' }

export default function AIRecommendations() {
  const { dest, choose } = useDestination()
  const [vehicle, setVehicle] = useState('car')
  const [arrival, setArrival] = useState(15)
  const [duration, setDuration] = useState(2)
  const [preference, setPreference] = useState('balanced')
  const [ev, setEv] = useState(false)
  const [maxPrice, setMaxPrice] = useState('')
  const [maxDist, setMaxDist] = useState('5')
  const params = { lat: dest.latitude, lng: dest.longitude, vehicle_type: vehicle, arrival_in_min: arrival, duration_hours: duration, preference,
    ev_required: ev, max_price: maxPrice || undefined, max_distance: maxDist || undefined }
  const res = useQuery({ queryKey: ['recommend', params], queryFn: () => api.recommend(params), refetchInterval: 15000 })
  const top = res.data?.results[0]

  return (
    <div className="space-y-6">
      <PageHeader title="Smart Parking Recommendation Engine" icon={<Sparkles className="size-5" />}
        subtitle="Ranked by an explainable score: predicted availability at arrival, distance and price – computed on the server." />
      <div className="card grid gap-4 p-5 md:grid-cols-2 xl:grid-cols-7">
        <div className="md:col-span-2"><span className="label">Destination</span><DestinationPicker compact /></div>
        <Field label="Vehicle"><select className="input" value={vehicle} onChange={(e) => setVehicle(e.target.value)}><option value="car">Car</option><option value="bike">Bike</option><option value="ev">EV</option></select></Field>
        <Field label="Arrive in (min)"><input className="input" type="number" min={0} max={240} value={arrival} onChange={(e) => setArrival(Number(e.target.value))} /></Field>
        <Field label="Stay (hours)"><input className="input" type="number" min={0.5} max={12} step={0.5} value={duration} onChange={(e) => setDuration(Number(e.target.value))} /></Field>
        <Field label="Priority">
          <select className="input" value={preference} onChange={(e) => setPreference(e.target.value)}>
            <option value="balanced">Balanced (40/35/25)</option><option value="nearest">Nearest</option><option value="cheapest">Cheapest</option><option value="availability">Most availability</option>
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Max ₹/h"><input className="input" type="number" min={0} value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder="Any" /></Field>
          <Field label="Max km"><input className="input" type="number" min={0.5} value={maxDist} onChange={(e) => setMaxDist(e.target.value)} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium xl:col-span-7"><input type="checkbox" checked={ev} onChange={(e) => setEv(e.target.checked)} className="accent-emerald-500" /><BatteryCharging className="size-4 text-cyan-500" /> EV charging required</label>
      </div>

      {res.isError ? <ErrorState message={errorMessage(res.error)} onRetry={res.refetch} /> : res.isLoading ? <div className="grid gap-4 lg:grid-cols-2"><SkeletonCards n={4} className="h-56" /></div> : (
        <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
          <div className="space-y-4">
            {res.data!.results.length === 0 && <div className="card"><EmptyState title="No eligible parking" description="Every facility was excluded – see the reasons below, or relax your limits." /></div>}
            {res.data!.results.map((r) => <RecCard key={r.location_id} r={r} duration={duration} />)}
            {res.data!.excluded.length > 0 && (
              <Card title="Excluded facilities" subtitle="Why some facilities were not ranked">
                <ul className="space-y-1.5 text-sm">{res.data!.excluded.map((e) => <li key={e.location_id} className="flex justify-between gap-3"><span>{e.name}</span><span className="text-right muted">{e.reason}</span></li>)}</ul>
              </Card>
            )}
          </div>
          <div className="space-y-4 xl:sticky xl:top-20 xl:self-start">
            <ParkingMap height={360} destination={[dest.latitude, dest.longitude]} recommendedId={top?.location_id} radiusKm={res.data!.max_distance_km}
              onMapClick={(lat, lng) => choose({ name: `Pinned point (${lat.toFixed(4)}, ${lng.toFixed(4)})`, latitude: lat, longitude: lng })}
              points={res.data!.results.map((r) => ({ id: r.location_id, name: r.name, latitude: r.latitude, longitude: r.longitude, available: r.available_now, total: r.type_capacity, hourly_price: r.hourly_price, demand_level: r.demand_level, extra: `Rank #${r.rank} · score ${r.score}` }))} />
            <Card title={<span className="flex items-center gap-2"><Info className="size-4" />How the score works</span>}>
              <p className="text-sm muted">{res.data!.methodology}</p>
              <div className="mt-3 flex h-3 overflow-hidden rounded-full">
                {Object.entries(res.data!.weights).map(([k, v]) => <div key={k} style={{ width: `${v * 100}%`, background: WEIGHT_COLORS[k as keyof typeof WEIGHT_COLORS] }} className="border-r-2 border-white last:border-0 dark:border-navy-900" />)}
              </div>
              <div className="mt-2 flex justify-between text-xs">
                {Object.entries(res.data!.weights).map(([k, v]) => <span key={k} className="flex items-center gap-1 capitalize"><span className="size-2 rounded-full" style={{ background: WEIGHT_COLORS[k as keyof typeof WEIGHT_COLORS] }} />{k} {(v * 100).toFixed(0)}%</span>)}
              </div>
              <div className="mt-3"><DataNote kind="estimate">Predicted availability is an ML estimate on demo data; travel time is distance-based (no traffic feed).</DataNote></div>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}

function RecCard({ r, duration }: { r: Recommendation; duration: number }) {
  const { portal } = useAuth()
  const first = r.rank === 1
  return (
    <article className={clsx('card p-5', first && 'ring-2 ring-emerald-500/60')}>
      <div className="flex items-start gap-4">
        <div className={clsx('grid size-12 shrink-0 place-items-center rounded-2xl text-lg font-extrabold', first ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300')}>
          {first ? <Crown className="size-5" /> : `#${r.rank}`}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold">{r.name}</h3>
            {first && <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300">Best match</Badge>}
            <DemandBadge level={r.demand_level} />
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{r.explanation}</p>
        </div>
        <div className="text-right">
          <p className="text-3xl font-extrabold tabular-nums">{r.score.toFixed(0)}</p>
          <p className="text-[11px] muted">score / 100</p>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 text-center text-sm sm:grid-cols-5">
        <Metric v={`${r.distance_km.toFixed(2)} km`} k={`~${r.walking_minutes} min walk`} />
        <Metric v={inr(r.hourly_price)} k={`/h · ~${inr(r.estimated_cost)} for ${duration}h`} />
        <Metric v={String(r.available_now)} k="free now" />
        <Metric v={String(r.predicted_free_at_arrival)} k={`free at arrival (+${Math.round(r.arrival.travel_minutes)}m)`} />
        <Metric v={`${r.predicted_available['60']}`} k="predicted free +60m (facility)" />
      </div>
      <div className="mt-4">
        <p className="mb-1 text-xs muted">Score contribution</p>
        <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/5">
          {(['availability', 'distance', 'price'] as const).map((k) => (
            <div key={k} title={`${k}: ${r.contributions[k]} pts (raw ${r.scores[k]})`} style={{ width: `${r.contributions[k]}%`, background: WEIGHT_COLORS[k] }} className="border-r-2 border-white last:border-0 dark:border-navy-900" />
          ))}
        </div>
        <div className="mt-1 flex flex-wrap gap-3 text-[11px] muted">
          {(['availability', 'distance', 'price'] as const).map((k) => <span key={k} className="capitalize">{k} {r.contributions[k]} pts</span>)}
          <span>· arrival risk <b className="text-slate-700 dark:text-slate-200">{r.arrival.risk_level}</b></span>
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <Link to={`${PORTAL_HOME[portal]}/parking/${r.location_id}`} className="btn btn-secondary btn-sm">Details & prediction</Link>
        {portal === 'driver' && <Link to={`/app/parking/${r.location_id}/book`} className="btn btn-primary btn-sm">Book Now</Link>}
      </div>
    </article>
  )
}

function Metric({ v, k }: { v: string; k: string }) {
  return <div className="rounded-xl bg-slate-50 px-2 py-2 dark:bg-white/5"><p className="font-bold">{v}</p><p className="text-[11px] leading-tight muted">{k}</p></div>
}
