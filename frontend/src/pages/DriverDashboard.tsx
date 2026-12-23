import { useQuery } from '@tanstack/react-query'
import { ArrowRight, CalendarCheck, CircleParking, Fuel, Gauge, ParkingSquare, Sparkles, SquareParking } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import DestinationPicker from '../components/DestinationPicker'
import LocationBanner, { useAutoLocate } from '../components/LocationBanner'
import ParkingCard from '../components/ParkingCard'
import ParkingMap from '../components/ParkingMap'
import { Badge, Card, DataNote, DemandBadge, EmptyState, ErrorState, PageHeader, SkeletonCards, StatCard } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { CURRENT_LOCATION_NAME } from '../hooks/useCurrentLocation'
import { useDestination } from '../hooks/useDestination'
import { api, errorMessage } from '../services/api'
import type { DemandLevel } from '../types'
import { BOOKING_STATUS, DEMAND, fmtDate, hhmm, inr } from '../utils/format'

export default function DriverDashboard() {
  const { user } = useAuth()
  const { dest, choose } = useDestination()
  useAutoLocate()
  const nav = useNavigate()
  const summary = useQuery({ queryKey: ['summary'], queryFn: api.summary, refetchInterval: 10000 })
  const nearby = useQuery({
    queryKey: ['locations', 'nearby', dest],
    queryFn: () => api.locations({ lat: dest.latitude, lng: dest.longitude, sort: 'distance', with_predictions: true }),
    refetchInterval: 15000,
  })
  const rec = useQuery({
    queryKey: ['recommend', 'dash', dest],
    queryFn: () => api.recommend({ lat: dest.latitude, lng: dest.longitude, vehicle_type: 'car', limit: 3 }),
    refetchInterval: 20000,
  })
  const mine = useQuery({ queryKey: ['driver-dashboard'], queryFn: api.driverDashboard, refetchInterval: 15000 })
  const savings = useQuery({ queryKey: ['my-savings'], queryFn: api.mySavings })
  const top = rec.data?.results[0]
  const s = summary.data

  return (
    <div className="space-y-6">
      <PageHeader title={`Hello, ${user?.full_name.split(' ')[0]} 👋`} subtitle="Where are you parking today?"
        actions={<Link to="/app/find" className="btn btn-primary"><SquareParking className="size-4" /> Find parking</Link>} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {summary.isLoading ? <SkeletonCards /> : summary.isError ? <div className="sm:col-span-4"><ErrorState message={errorMessage(summary.error)} onRetry={summary.refetch} /></div> : s && (
          <>
            <StatCard label="Available spaces" value={s.available} icon={<CircleParking className="size-4" />} tone="emerald" hint={`across ${s.locations} facilities`} />
            <StatCard label="Occupied spaces" value={s.occupied} icon={<ParkingSquare className="size-4" />} tone="red" hint={`${s.reserved} reserved`} />
            <StatCard label="Total capacity" value={s.total} icon={<Gauge className="size-4" />} tone="navy" hint={`${s.occupancy_pct}% city-wide occupancy`} />
            <StatCard label="Active reservations" value={mine.data?.active_bookings.length ?? '–'} icon={<CalendarCheck className="size-4" />} tone="blue" hint={`${mine.data?.total_bookings ?? 0} bookings in total`} />
          </>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="Parking near you" subtitle="Click the map to change destination · marker = free spaces now"
          action={<Link to="/app/find" className="btn btn-ghost btn-sm">Open search <ArrowRight className="size-3.5" /></Link>}>
          <div className="mb-3 space-y-2"><LocationBanner /><DestinationPicker compact /></div>
          <ParkingMap height={360}
            destination={[dest.latitude, dest.longitude]} destinationLabel={dest.name === CURRENT_LOCATION_NAME ? 'You are here' : dest.name}
            recommendedId={top?.location_id}
            onSelect={(id) => nav(`/app/parking/${id}`)}
            onMapClick={(lat, lng) => choose({ name: `Pinned point (${lat.toFixed(4)}, ${lng.toFixed(4)})`, latitude: lat, longitude: lng })}
            points={(nearby.data?.items ?? []).map((l) => ({ id: l.id, name: l.name, latitude: l.latitude, longitude: l.longitude, available: l.availability.available, total: l.availability.total, hourly_price: l.hourly_price, demand_level: l.availability.demand_level, status: l.status }))} />
          <div className="mt-2"><DataNote>{nearby.data?.data_note ?? 'Demonstration facilities.'}</DataNote></div>
        </Card>

        <Card title={<span className="flex items-center gap-2"><Sparkles className="size-4 text-emerald-500" /> AI recommended parking</span>} subtitle={`For ${dest.name} · car · arriving in ~15 min`}>
          {rec.isLoading ? <SkeletonCards n={1} className="h-48" /> : rec.isError ? <ErrorState message={errorMessage(rec.error)} onRetry={rec.refetch} /> : !top ? (
            <EmptyState title="No suitable facility" description="All nearby facilities are full, closed or out of range." />
          ) : (
            <div className="space-y-4">
              <div className="rounded-2xl bg-gradient-to-br from-navy-800 to-navy-950 p-4 text-white">
                <div className="flex items-center justify-between">
                  <Badge className="bg-emerald-400/15 text-emerald-300 ring-emerald-400/30">#1 · score {top.score.toFixed(0)}/100</Badge>
                  <span className="text-xs text-slate-300">{top.distance_km.toFixed(1)} km</span>
                </div>
                <p className="mt-3 text-lg font-bold">{top.name}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">{top.explanation}</p>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-lg bg-white/5 py-1.5"><b className="block text-base">{top.available_now}</b>free now</div>
                  <div className="rounded-lg bg-white/5 py-1.5"><b className="block text-base">{top.predicted_free_at_arrival}</b>at arrival</div>
                  <div className="rounded-lg bg-white/5 py-1.5"><b className="block text-base">{inr(top.hourly_price)}</b>/hour</div>
                </div>
                <div className="mt-3 flex gap-2">
                  <Link to={`/app/parking/${top.location_id}/book`} className="btn btn-accent btn-sm flex-1">Book now</Link>
                  <Link to="/app/recommendations" className="btn btn-sm flex-1 border border-white/20 text-white hover:bg-white/10">All options</Link>
                </div>
              </div>
              {rec.data!.results.slice(1).map((r) => (
                <Link key={r.location_id} to={`/app/parking/${r.location_id}`} className="flex items-center justify-between rounded-xl px-2 py-1.5 text-sm hover:bg-slate-50 dark:hover:bg-white/5">
                  <span><b className="mr-2 text-slate-400">#{r.rank}</b>{r.name}</span><span className="text-xs muted">{r.score.toFixed(0)} pts</span>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="Nearby parking facilities" subtitle={`Sorted by distance from ${dest.name}`}>
          {nearby.isLoading ? <div className="grid gap-4 md:grid-cols-2"><SkeletonCards n={4} className="h-64" /></div> : (
            <div className="grid gap-4 md:grid-cols-2">
              {nearby.data?.items.slice(0, 4).map((l) => <ParkingCard key={l.id} loc={l} />)}
            </div>
          )}
        </Card>
        <div className="space-y-6">
          <Card title="Parking demand overview" subtitle="Facilities by current demand level">
            <div className="space-y-2">
              {(Object.keys(DEMAND) as DemandLevel[]).map((k) => (
                <div key={k} className="flex items-center justify-between text-sm">
                  <DemandBadge level={k} />
                  <span className="font-semibold tabular-nums">{s?.demand_distribution[k] ?? 0}</span>
                </div>
              ))}
            </div>
          </Card>
          <Card title="Recent bookings" action={<Link to="/app/history" className="btn btn-ghost btn-sm">All</Link>}>
            {mine.data?.recent_bookings.length ? (
              <ul className="space-y-3">
                {mine.data.recent_bookings.map((b) => (
                  <li key={b.id}>
                    <Link to={`/app/bookings/${b.id}`} className="flex items-center justify-between gap-2 text-sm hover:opacity-80">
                      <span className="min-w-0"><span className="block truncate font-medium">{b.location_name}</span><span className="text-xs muted">{fmtDate(b.booking_date)} · {hhmm(b.start_time)}–{hhmm(b.end_time)}</span></span>
                      <Badge className={BOOKING_STATUS[b.status]}>{b.status}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <EmptyState title="No bookings yet" description="Book a slot to see it here." />}
          </Card>
          {savings.data && (
            <Card title={<span className="flex items-center gap-2"><Fuel className="size-4 text-cyan-500" />Your estimated savings</span>}>
              <p className="text-sm">Across <b>{savings.data.trips}</b> booked trips: ~<b>{savings.data.total.time_saved_min.toFixed(0)} min</b> and ~<b>{inr(savings.data.total.money_saved)}</b> of fuel.</p>
              <div className="mt-2"><DataNote kind="estimate">Estimate from adjustable assumptions, not measured. <Link to="/app/savings" className="underline">See formula</Link></DataNote></div>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
