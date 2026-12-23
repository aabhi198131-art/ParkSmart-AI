import { useQuery } from '@tanstack/react-query'
import { ClipboardList, Download } from 'lucide-react'
import { useState } from 'react'
import { SimpleBarChart } from '../components/charts'
import { Card, DataNote, ErrorState, PageHeader, Skeleton, StatCard, Tabs } from '../components/ui'
import { api, errorMessage } from '../services/api'
import { inr } from '../utils/format'
import { downloadBookingsCsv } from './ManageBookings'

export default function Reports() {
  const [period, setPeriod] = useState<'daily' | 'monthly'>('daily')
  const res = useQuery({ queryKey: ['reports', period], queryFn: () => api.reports(period, period === 'daily' ? 45 : 365) })
  if (res.isError) return <ErrorState message={errorMessage(res.error)} onRetry={res.refetch} />
  const items = res.data?.items ?? []
  return (
    <div className="space-y-6">
      <PageHeader title="Reports" icon={<ClipboardList className="size-5" />} subtitle="Daily and monthly booking reports with CSV export."
        actions={<>
          <Tabs value={period} onChange={setPeriod} tabs={[{ value: 'daily', label: 'Daily' }, { value: 'monthly', label: 'Monthly' }]} />
          <button className="btn btn-primary" onClick={() => downloadBookingsCsv()}><Download className="size-4" /> Export all bookings</button>
        </>} />
      {res.data && (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Bookings" value={res.data.totals.bookings} tone="blue" />
          <StatCard label="Estimated revenue" value={inr(res.data.totals.revenue)} tone="emerald" hint="demo amounts" />
          <StatCard label="Cancelled" value={res.data.totals.cancelled} tone="red" />
        </div>
      )}
      <Card title={period === 'daily' ? 'Daily bookings' : 'Monthly bookings'}>
        {res.isLoading ? <Skeleton className="h-64" /> : <SimpleBarChart data={[...items].reverse() as unknown as Record<string, unknown>[]} xKey="period" yKey="total" name="Bookings" />}
      </Card>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="table-head"><tr><th className="px-4 py-3">Period</th><th className="px-3 py-3 text-right">Total</th><th className="px-3 py-3 text-right">Confirmed</th><th className="px-3 py-3 text-right">Completed</th><th className="px-3 py-3 text-right">Cancelled</th><th className="px-3 py-3 text-right">Parking hours</th><th className="px-4 py-3 text-right">Est. revenue</th></tr></thead>
          <tbody>{items.map((r) => (
            <tr key={r.period} className="table-row"><td className="px-4 py-2.5 font-medium">{r.period}</td><td className="px-3 py-2.5 text-right tabular-nums">{r.total}</td><td className="px-3 py-2.5 text-right tabular-nums">{r.confirmed}</td><td className="px-3 py-2.5 text-right tabular-nums">{r.completed}</td><td className="px-3 py-2.5 text-right tabular-nums">{r.cancelled}</td><td className="px-3 py-2.5 text-right tabular-nums">{r.hours}</td><td className="px-4 py-2.5 text-right tabular-nums">{inr(r.revenue, 2)}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <DataNote>Revenue is the sum of estimated booking amounts for confirmed and completed bookings. No payments are processed in this prototype.</DataNote>
    </div>
  )
}
