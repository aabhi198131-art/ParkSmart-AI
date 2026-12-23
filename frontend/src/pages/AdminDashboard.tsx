import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle, CalendarCheck, CheckCircle2, CircleParking, Gauge, IndianRupee, MapPinned, ParkingSquare, PlayCircle, SquareParking, TicketCheck,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { LocationOccupancyBars, OccupancyLineChart, SimpleBarChart } from '../components/charts'
import ParkingMap from '../components/ParkingMap'
import { Card, DataNote, DemandBadge, ErrorState, PageHeader, SkeletonCards, StatCard } from '../components/ui'
import { api, errorMessage } from '../services/api'
import { fmtTime, inr } from '../utils/format'
import { TREND_ICON } from './ParkingDetails'

export default function AdminDashboard() {
  const ov = useQuery({ queryKey: ['admin-overview'], queryFn: api.overview, refetchInterval: 5000 })
  const occ = useQuery({ queryKey: ['admin-occupancy', 24], queryFn: () => api.occupancy(24), refetchInterval: 30000 })
  const rev = useQuery({ queryKey: ['admin-revenue', 14], queryFn: () => api.revenue(14), refetchInterval: 30000 })
  const demand = useQuery({ queryKey: ['demand', 28], queryFn: () => api.demand(28), refetchInterval: 60000 })
  const heat = useQuery({ queryKey: ['heatmap'], queryFn: api.heatmap, refetchInterval: 10000 })
  const m = ov.data?.metrics

  return (
    <div className="space-y-6">
      <PageHeader title="Parking Command Center" subtitle="City-wide operations, live from the backend (refreshes every 5 s)."
        actions={<>
          <Link to="/admin/simulation" className="btn btn-secondary"><ParkingSquare className="size-4" /> Simulation</Link>
          <Link to="/admin/demo" className="btn btn-primary"><PlayCircle className="size-4" /> Live demo guide</Link>
        </>} />
      {ov.isError ? <ErrorState message={errorMessage(ov.error)} onRetry={ov.refetch} /> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {!m ? <SkeletonCards n={10} /> : (
            <>
              <StatCard label="Parking locations" value={m.total_locations} icon={<MapPinned className="size-4" />} />
              <StatCard label="Total spaces" value={m.total_spaces} icon={<SquareParking className="size-4" />} tone="slate" hint={`${m.disabled_spaces} disabled`} />
              <StatCard label="Available" value={m.available_spaces} icon={<CircleParking className="size-4" />} tone="emerald" />
              <StatCard label="Occupied" value={m.occupied_spaces} icon={<ParkingSquare className="size-4" />} tone="red" />
              <StatCard label="Reserved" value={m.reserved_spaces} icon={<TicketCheck className="size-4" />} tone="blue" />
              <StatCard label="Active bookings" value={m.active_bookings} icon={<CalendarCheck className="size-4" />} tone="blue" hint={`${m.bookings_today} for today`} />
              <StatCard label="Completed bookings" value={m.completed_bookings} icon={<CheckCircle2 className="size-4" />} tone="emerald" hint={`${m.cancelled_bookings} cancelled`} />
              <StatCard label="Estimated revenue" value={inr(m.estimated_revenue)} icon={<IndianRupee className="size-4" />} tone="amber" hint={`${inr(m.estimated_revenue_today)} today · demo amounts`} />
              <StatCard label="Average occupancy" value={`${m.average_occupancy_pct}%`} icon={<Gauge className="size-4" />} tone="cyan" />
              <StatCard label="High-demand locations" value={m.high_demand_locations} icon={<AlertTriangle className="size-4" />} tone="red" hint="high or critical now" />
            </>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Location-wise occupancy" subtitle="Current, including reserved spaces · colour = demand level">
          {ov.data ? <LocationOccupancyBars data={ov.data.locations.map((l) => ({ name: l.name, occupancy_pct: l.occupancy_pct, demand_level: l.demand_level }))} /> : <SkeletonCards n={1} className="h-64" />}
        </Card>
        <Card title="Parking utilization trend" subtitle="City-wide occupancy, last 24 h (history + live snapshots)">
          {occ.data ? <OccupancyLineChart data={occ.data.series.map((p) => ({ label: fmtTime(p.timestamp), occ: p.occupancy_pct }))} series={[{ key: 'occ', name: 'Occupancy' }]} /> : <SkeletonCards n={1} className="h-64" />}
        </Card>
        <Card title="Booking trend" subtitle="Bookings per day, last 14 days">
          {rev.data ? <SimpleBarChart data={rev.data.daily.map((d) => ({ ...d, label: d.date.slice(5) }))} xKey="label" yKey="bookings" name="Bookings" /> : <SkeletonCards n={1} className="h-64" />}
        </Card>
        <Card title="Revenue trend" subtitle="Estimated booking amounts per day (demo, no payments)">
          {rev.data ? <SimpleBarChart data={rev.data.daily.map((d) => ({ ...d, label: d.date.slice(5) }))} xKey="label" yKey="revenue" name="Revenue" formatter={(v) => inr(v)} /> : <SkeletonCards n={1} className="h-64" />}
        </Card>
        <Card title="Peak parking hours" subtitle="Average occupancy by hour, last 28 days">
          {demand.data ? <OccupancyLineChart data={demand.data.hourly_profile} series={[{ key: 'weekday', name: 'Weekday' }, { key: 'weekend', name: 'Weekend' }]} /> : <SkeletonCards n={1} className="h-64" />}
        </Card>
        <Card title="Parking demand heatmap" subtitle="Current demand by facility" padded={false}>
          {heat.data ? (
            <ParkingMap mode="heat" height={300} points={heat.data.locations.map((l) => ({ id: l.location_id, name: l.name, latitude: l.latitude, longitude: l.longitude, available: l.available, total: l.capacity, hourly_price: 0, demand_level: l.demand_level, status: l.status, occupancy_pct: l.occupancy_pct }))} />
          ) : <SkeletonCards n={1} className="h-72" />}
        </Card>
      </div>

      <Card title="AI demand predictions" subtitle="Current state and ML forecast for the next 60 minutes" padded={false}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="table-head"><tr><th className="px-5 py-3">Facility</th><th className="px-3 py-3">Status</th><th className="px-3 py-3 text-right">Free</th><th className="px-3 py-3 text-right">Occupied</th><th className="px-3 py-3 text-right">Reserved</th><th className="px-3 py-3 text-right">Occupancy</th><th className="px-3 py-3">Demand</th><th className="px-3 py-3 text-right">Pred. free +60m</th><th className="px-5 py-3">Trend</th></tr></thead>
            <tbody>
              {ov.data?.locations.map((l) => {
                const T = TREND_ICON[l.trend as keyof typeof TREND_ICON]
                return (
                  <tr key={l.location_id} className="table-row">
                    <td className="px-5 py-3 font-medium">{l.name}</td><td className="px-3 py-3 capitalize">{l.status}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{l.available}</td><td className="px-3 py-3 text-right tabular-nums">{l.occupied}</td><td className="px-3 py-3 text-right tabular-nums">{l.reserved}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{l.occupancy_pct}%</td><td className="px-3 py-3"><DemandBadge level={l.demand_level} /></td>
                    <td className="px-3 py-3 text-right tabular-nums">{l.predicted_available_60}</td><td className="px-5 py-3"><span className="flex items-center gap-1 capitalize"><T className="size-4" />{l.trend}</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <DataNote>{ov.data?.data_note}</DataNote>
    </div>
  )
}
