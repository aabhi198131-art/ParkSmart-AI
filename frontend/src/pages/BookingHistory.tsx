import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarCheck, History, Search } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Badge, ConfirmDialog, EmptyState, ErrorState, PageHeader, SkeletonCards } from '../components/ui'
import { api, errorMessage } from '../services/api'
import type { Booking } from '../types'
import { BOOKING_STATUS, fmtDate, hhmm, inr } from '../utils/format'

export default function BookingHistory({ mode }: { mode: 'active' | 'history' }) {
  const qc = useQueryClient()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [toCancel, setToCancel] = useState<Booking | null>(null)
  const statusParam = mode === 'active' ? 'pending,confirmed' : status || undefined
  const res = useQuery({ queryKey: ['my-bookings', mode, q, status, page], queryFn: () => api.myBookings({ q: q || undefined, status: statusParam, page, page_size: 10 }), refetchInterval: 20000 })
  const cancel = useMutation({
    mutationFn: (id: number) => api.cancelBooking(id),
    onSuccess: (b) => { toast.success(`Booking ${b.booking_reference} cancelled`); qc.invalidateQueries(); setToCancel(null) },
    onError: (e) => { toast.error(errorMessage(e)); setToCancel(null) },
  })
  const pages = res.data ? Math.max(1, Math.ceil(res.data.total / res.data.page_size)) : 1

  return (
    <div className="space-y-5">
      <PageHeader title={mode === 'active' ? 'My Bookings' : 'Booking History'} icon={mode === 'active' ? <CalendarCheck className="size-5" /> : <History className="size-5" />}
        subtitle={mode === 'active' ? 'Upcoming and in-progress reservations.' : 'Every reservation you have made.'}
        actions={<Link to="/app/find" className="btn btn-primary">New booking</Link>} />
      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder="Search by reference or facility…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} />
        </div>
        {mode === 'history' && (
          <select className="input w-48" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }} aria-label="Filter by status">
            <option value="">All statuses</option>
            {['confirmed', 'pending', 'completed', 'cancelled', 'expired'].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        )}
      </div>
      {res.isError ? <ErrorState message={errorMessage(res.error)} onRetry={res.refetch} /> : res.isLoading ? <div className="space-y-3"><SkeletonCards n={3} className="h-24" /></div> :
        !res.data?.items.length ? <div className="card"><EmptyState title={mode === 'active' ? 'No active bookings' : 'No bookings found'} description="Find parking and reserve a slot in seconds." action={<Link to="/app/find" className="btn btn-primary">Find parking</Link>} /></div> : (
          <div className="space-y-3">
            {res.data.items.map((b) => (
              <div key={b.id} className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div className="grid size-14 shrink-0 place-items-center rounded-xl bg-navy-700/5 text-center dark:bg-white/5">
                  <span className="text-[10px] font-semibold text-slate-500 uppercase">{new Date(b.booking_date + 'T00:00').toLocaleString('en', { month: 'short' })}</span>
                  <span className="-mt-1 text-xl font-bold">{b.booking_date.slice(8)}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{b.location_name}</p><Badge className={BOOKING_STATUS[b.status]}>{b.status}</Badge></div>
                  <p className="text-sm muted">{fmtDate(b.booking_date)} · {hhmm(b.start_time)}–{hhmm(b.end_time)} · Slot {b.slot_number} · <span className="font-mono">{b.booking_reference}</span></p>
                </div>
                <p className="text-lg font-bold">{inr(b.total_price, 2)}</p>
                <div className="flex gap-2">
                  <Link to={`/app/bookings/${b.id}`} className="btn btn-secondary btn-sm">View</Link>
                  {(b.status === 'confirmed' || b.status === 'pending') && <button className="btn btn-sm border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-500/30 dark:hover:bg-red-500/10" onClick={() => setToCancel(b)}>Cancel</button>}
                </div>
              </div>
            ))}
            {pages > 1 && (
              <div className="flex items-center justify-center gap-3 pt-2 text-sm">
                <button className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
                <span className="muted">Page {page} of {pages}</span>
                <button className="btn btn-secondary btn-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
              </div>
            )}
          </div>
        )}
      <ConfirmDialog open={!!toCancel} onClose={() => setToCancel(null)} onConfirm={() => toCancel && cancel.mutate(toCancel.id)} loading={cancel.isPending} danger
        title="Cancel booking?" confirmLabel="Cancel booking" message={toCancel && <>Release slot <b>{toCancel.slot_number}</b> at <b>{toCancel.location_name}</b> ({fmtDate(toCancel.booking_date)}, {hhmm(toCancel.start_time)}–{hhmm(toCancel.end_time)})?</>} />
    </div>
  )
}
