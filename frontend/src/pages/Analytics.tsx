import { useQuery } from '@tanstack/react-query'
import { TrendingUp } from 'lucide-react'
import { useState } from 'react'
import { GroupedBars, OccupancyLineChart, SimpleBarChart } from '../components/charts'
import { Card, DataNote, DemandBadge, ErrorState, PageHeader, Skeleton, StatCard, Tabs } from '../components/ui'
import { api, errorMessage } from '../services/api'
import type { DemandLevel } from '../types'
import { DEMAND, fmtTime, inr } from '../utils/format'

export default function Analytics() {
  const [days, setDays] = useState<'7' | '28' | '42'>('28')
  const [hours, setHours] = useState<'24' | '72' | '168'>('24')
  const d = useQuery({ queryKey: ['demand', Number(days)], queryFn: () => api.demand(Number(days)) })
  const occ = useQuery({ queryKey: ['admin-occupancy', Number(hours)], queryFn: () => api.occupancy(Number(hours)) })
  const rev = useQuery({ queryKey: ['admin-revenue', 30], queryFn: () => api.revenue(30) })
  if (d.isError) return <ErrorState message={errorMessage(d.error)} onRetry={d.refetch} />
  const a = d.data

  return (
    <div className="space-y-6">
      <PageHeader title="Parking Demand Intelligence" icon={<TrendingUp className="size-5" />} subtitle="Peak hours, weekday vs weekend, facility utilisation and trends from historical records."
        actions={<Tabs value={days} onChange={setDays} tabs={[{ value: '7', label: '7 days' }, { value: '28', label: '28 days' }, { value: '42', label: '6 weeks' }]} />} />
      {!a ? <Skeleton className="h-96" /> : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Weekday avg occupancy" value={`${a.weekday_vs_weekend.weekday_avg_pct ?? '–'}%`} tone="blue" />
            <StatCard label="Weekend avg occupancy" value={`${a.weekday_vs_weekend.weekend_avg_pct ?? '–'}%`} tone="amber" />
            <StatCard label="Weekday peak" value={a.peak_hours.weekday[0]?.hour ?? '–'} hint={`${a.peak_hours.weekday[0]?.occupancy_pct ?? '–'}% average`} tone="red" />
            <StatCard label="Weekend peak" value={a.peak_hours.weekend[0]?.hour ?? '–'} hint={`${a.peak_hours.weekend[0]?.occupancy_pct ?? '–'}% average`} tone="red" />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Hourly demand profile" subtitle="Average occupancy by hour of day">
              <OccupancyLineChart data={a.hourly_profile} series={[{ key: 'weekday', name: 'Weekday' }, { key: 'weekend', name: 'Weekend' }]} />
            </Card>
            <Card title="Occupancy trend" subtitle="Daily average occupancy, last 14 days">
              <OccupancyLineChart data={a.daily_trend.map((x) => ({ label: x.date.slice(5), occ: x.occupancy_pct }))} series={[{ key: 'occ', name: 'Daily average' }]} />
            </Card>
            <Card title="Location-wise demand comparison" subtitle="Weekday vs weekend average occupancy">
              <GroupedBars data={a.locations.map((l) => ({ name: l.name.replace(' Parking', ''), weekday: l.weekday_avg_pct, weekend: l.weekend_avg_pct }))} xKey="name" series={[{ key: 'weekday', name: 'Weekday' }, { key: 'weekend', name: 'Weekend' }]} unit="%" />
            </Card>
            <Card title="Utilization by facility" subtitle="Classification based on each facility's peak-hour occupancy" padded={false}>
              <table className="w-full text-sm">
                <thead className="table-head"><tr><th className="px-5 py-2.5">Facility</th><th className="px-3 py-2.5 text-right">Avg</th><th className="px-3 py-2.5">Peak hour</th><th className="px-3 py-2.5 text-right">Peak</th><th className="px-5 py-2.5">Class</th></tr></thead>
                <tbody>{a.locations.map((l) => (
                  <tr key={l.location_id} className="table-row"><td className="px-5 py-2.5 font-medium">{l.name}</td><td className="px-3 py-2.5 text-right tabular-nums">{l.avg_occupancy_pct}%</td><td className="px-3 py-2.5">{l.peak_hour}</td><td className="px-3 py-2.5 text-right tabular-nums">{l.peak_occupancy_pct}%</td><td className="px-5 py-2.5"><DemandBadge level={l.utilization_class} /></td></tr>
                ))}</tbody>
              </table>
            </Card>
          </div>
          <div className="grid gap-6 lg:grid-cols-3">
            <Card title="Current demand classification">
              <div className="space-y-2">
                {(Object.keys(DEMAND) as DemandLevel[]).map((k) => <div key={k} className="flex items-center justify-between"><DemandBadge level={k} /><b>{a.current_distribution[k]}</b></div>)}
              </div>
              <p className="mt-4 text-xs muted">High-demand: {a.high_demand_locations.join(', ') || 'none'}.</p>
              <p className="mt-1 text-xs muted">Lower-demand: {a.low_demand_locations.join(', ') || 'none'}.</p>
            </Card>
            <Card className="lg:col-span-2" title="Estimated future demand" subtitle="ML forecast: occupancy now vs in 60 minutes">
              <GroupedBars data={a.current.map((c) => ({ name: c.name.replace(' Parking', ''), now: c.occupancy_pct, in60: c.predicted_occupancy_pct_60 }))} xKey="name" series={[{ key: 'now', name: 'Now' }, { key: 'in60', name: 'Predicted +60 min' }]} unit="%" height={260} />
            </Card>
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Parking utilization" subtitle="City-wide occupancy" action={<Tabs value={hours} onChange={setHours} tabs={[{ value: '24', label: '24h' }, { value: '72', label: '3d' }, { value: '168', label: '7d' }]} />}>
              {occ.data ? <OccupancyLineChart data={occ.data.series.map((p) => ({ label: Number(hours) > 24 ? p.timestamp.slice(5, 13).replace('T', ' ') + 'h' : fmtTime(p.timestamp), occ: p.occupancy_pct }))} series={[{ key: 'occ', name: 'Occupancy' }]} /> : <Skeleton className="h-64" />}
            </Card>
            <Card title="Revenue by facility" subtitle={rev.data ? `Total ${inr(rev.data.total)} estimated (30 days)` : ''}>
              {rev.data ? <SimpleBarChart data={rev.data.by_location.map((r) => ({ ...r, name: r.name.replace(' Parking', '') }))} xKey="name" yKey="revenue" name="Revenue" formatter={(v) => inr(v)} /> : <Skeleton className="h-64" />}
            </Card>
          </div>
          <DataNote>Sources: {Object.entries(a.data_sources).map(([k, v]) => `${v.toLocaleString()} ${k} records`).join(', ')}. Synthetic history is demonstration data.</DataNote>
        </>
      )}
    </div>
  )
}
