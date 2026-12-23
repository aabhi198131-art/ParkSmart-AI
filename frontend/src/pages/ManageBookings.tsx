import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarClock, Download, Search } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Badge, ConfirmDialog, EmptyState, ErrorState, Modal, PageHeader, Skeleton } from '../components/ui'
import { api, errorMessage } from '../services/api'
import type { Booking } from '../types'
import { BOOKING_STATUS, fmtDate, fmtDateTime, hhmm, inr } from '../utils/format'

export async function downloadBookingsCsv(params: object = {}) {
  try {
    const r = await api.exportBookings(params)
    const url = URL.createObjectURL(r.data as Blob)
    const a = document.createElement('a')
    a.href = url
    a.download = /filename="(.+)"/.exec(r.headers['content-disposition'] ?? '')?.[1] ?? 'bookings.csv'
    a.click()
    URL.revokeObjectURL(url)
    toast.success('Booking report exported')
  } catch (e) {
    toast.error(errorMessage(e))
  }
}

export default function ManageBookings() {
  const qc = useQueryClient()
  const [f, setF] = useState({ q: '', status: '', location_id: '', date_from: '', date_to: '', source: '' })
  const [page, setPage] = useState(1)
  const [view, setView] = useState<Booking | null>(null)
  const [toCancel, setToCancel] = useState<Booking | null>(null)
  const locs = useQuery({ queryKey: ['locations', 'all'], queryFn: () => api.locations({ sort: 'name', page_size: 200 }) })
  const params = Object.fromEntries(Object.entries({ ...f, page, page_size: 15 }).filter(([, v]) => v !== ''))
  const res = useQuery({ queryKey: ['admin-bookings', params], queryFn: () => api.allBookings(params), refetchInterval: 10000 })
  const cancel = useMutation({
    mutationFn: (id: number) => api.cancelBooking(id),
    onSuccess: (b) => { toast.success(`Cancelled ${b.booking_reference}`); setToCancel(null); setView(null); qc.invalidateQueries() },
    onError: (e) => { toast.error(errorMessage(e)); setToCancel(null) },
  })
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setF({ ...f, [k]: e.target.value }); setPage(1) }
  const pages = res.data ? Math.max(1, Math.ceil(res.data.total / res.data.page_size)) : 1

  return (
    <div className="space-y-5">
      <PageHeader title="Bookings" icon={<CalendarClock className="size-5" />} subtitle="Search, filter, inspect and cancel reservations."
        actions={<button className="btn btn-secondary" onClick={() => downloadBookingsCsv({ date_from: f.date_from || undefined, date_to: f.date_to || undefined, status: f.status || undefined })}><Download className="size-4" /> Export CSV</button>} />
      <div className="card grid gap-3 p-4 md:grid-cols-6">
        <div className="relative md:col-span-2"><Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" /><input className="input pl-9" placeholder="Reference, driver or facility…" value={f.q} onChange={set('q')} /></div>
        <select className="input" value={f.status} onChange={set('status')} aria-label="Status"><option value="">All statuses</option>{['confirmed', 'pending', 'completed', 'cancelled', 'expired'].map((s) => <option key={s}>{s}</option>)}</select>
        <select className="input" value={f.location_id} onChange={set('location_id')} aria-label="Facility"><option value="">All facilities</option>{locs.data?.items.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
        <input className="input" type="date" value={f.date_from} onChange={set('date_from')} aria-label="From date" />
        <input className="input" type="date" value={f.date_to} onChange={set('date_to')} aria-label="To date" />
        <select className="input md:col-span-2" value={f.source} onChange={set('source')} aria-label="Source"><option value="">All sources</option><option value="user">Driver bookings</option><option value="simulation">Simulation</option><option value="seed">Seeded demo history</option></select>
      </div>
      {res.isError ? <ErrorState message={errorMessage(res.error)} onRetry={res.refetch} /> : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="table-head"><tr><th className="px-4 py-3">Reference</th><th className="px-3 py-3">Driver</th><th className="px-3 py-3">Facility</th><th className="px-3 py-3">Slot</th><th className="px-3 py-3">Date</th><th className="px-3 py-3">Time</th><th className="px-3 py-3 text-right">Price</th><th className="px-3 py-3">Status</th><th className="px-4 py-3" /></tr></thead>
            <tbody>
              {res.isLoading && <tr><td colSpan={9} className="p-4"><Skeleton className="h-40" /></td></tr>}
              {res.data?.items.length === 0 && <tr><td colSpan={9}><EmptyState title="No bookings match these filters" /></td></tr>}
              {res.data?.items.map((b) => (
                <tr key={b.id} className="table-row hover:bg-slate-50 dark:hover:bg-white/5">
                  <td className="px-4 py-3 font-mono text-xs">{b.booking_reference}{b.source !== 'user' && <Badge className="ml-1.5 bg-slate-100 text-slate-500 ring-slate-500/10 dark:bg-white/5">{b.source}</Badge>}</td>
                  <td className="px-3 py-3">{b.driver_name}</td><td className="px-3 py-3">{b.location_name}</td><td className="px-3 py-3">{b.slot_number}</td>
                  <td className="px-3 py-3 whitespace-nowrap">{fmtDate(b.booking_date)}</td><td className="px-3 py-3 whitespace-nowrap">{hhmm(b.start_time)}–{hhmm(b.end_time)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{inr(b.total_price, 2)}</td><td className="px-3 py-3"><Badge className={BOOKING_STATUS[b.status]}>{b.status}</Badge></td>
                  <td className="px-4 py-3 text-right"><button className="btn btn-ghost btn-sm" onClick={() => setView(b)}>Details</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {res.data && (
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm dark:border-white/5">
              <span className="muted">{res.data.total} booking(s)</span>
              <div className="flex items-center gap-2"><button className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</button><span className="muted">{page}/{pages}</span><button className="btn btn-secondary btn-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button></div>
            </div>
          )}
        </div>
      )}
      <Modal open={!!view} onClose={() => setView(null)} title={`Booking ${view?.booking_reference}`}
        footer={view && (view.status === 'confirmed' || view.status === 'pending') ? <button className="btn btn-danger" onClick={() => setToCancel(view)}>Cancel booking</button> : undefined}>
        {view && (
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {[['Driver', `${view.driver_name} (${view.driver_email})`], ['Facility', view.location_name], ['Slot', `${view.slot_number} · ${view.vehicle_type}`], ['Vehicle', view.vehicle_number ?? '—'],
              ['Date', fmtDate(view.booking_date)], ['Time', `${hhmm(view.start_time)}–${hhmm(view.end_time)} (${view.duration} h)`], ['Price', `${inr(view.hourly_price)}/h · total ${inr(view.total_price, 2)}`],
              ['Status', view.status], ['Source', view.source], ['Created', fmtDateTime(view.created_at)], ['Cancelled', view.cancelled_at ? fmtDateTime(view.cancelled_at) : '—']].map(([k, v]) => (
              <div key={k}><dt className="text-xs muted">{k}</dt><dd className="font-medium">{v}</dd></div>
            ))}
          </dl>
        )}
      </Modal>
      <ConfirmDialog open={!!toCancel} onClose={() => setToCancel(null)} onConfirm={() => toCancel && cancel.mutate(toCancel.id)} danger loading={cancel.isPending}
        title="Cancel booking?" confirmLabel="Cancel booking" message="Only active bookings that have not ended can be cancelled. The slot is released immediately." />
    </div>
  )
}
