import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, ExternalLink, XCircle } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Badge, Card, ConfirmDialog, DataNote, ErrorState, Skeleton } from '../components/ui'
import { api, errorMessage } from '../services/api'
import { BOOKING_STATUS, directionsUrl, fmtDate, fmtDateTime, hhmm, inr } from '../utils/format'

export default function BookingConfirmation() {
  const id = Number(useParams().id)
  const qc = useQueryClient()
  const [ask, setAsk] = useState(false)
  const q = useQuery({ queryKey: ['booking', id], queryFn: () => api.booking(id) })
  const avail = useQuery({ queryKey: ['location', q.data?.location_id], queryFn: () => api.location(q.data!.location_id), enabled: !!q.data, refetchInterval: 10000 })
  const cancel = useMutation({
    mutationFn: () => api.cancelBooking(id),
    onSuccess: () => { toast.success('Booking cancelled – the slot is available again.'); qc.invalidateQueries(); setAsk(false) },
    onError: (e) => { toast.error(errorMessage(e)); setAsk(false) },
  })
  if (q.isError) return <ErrorState message={errorMessage(q.error)} />
  if (!q.data) return <Skeleton className="h-96" />
  const b = q.data
  const active = b.status === 'confirmed' || b.status === 'pending'
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="text-center">
        {active ? <CheckCircle2 className="mx-auto size-14 text-emerald-500" /> : <XCircle className="mx-auto size-14 text-slate-400" />}
        <h1 className="mt-3 text-2xl font-bold">{active ? 'Your parking is reserved' : `Booking ${b.status}`}</h1>
        <p className="mt-1 text-sm muted">Reference <b className="font-mono text-slate-800 dark:text-slate-200">{b.booking_reference}</b></p>
      </div>
      <Card>
        <div className="flex items-start justify-between">
          <div>
            <p className="text-lg font-semibold">{b.location_name}</p>
            <p className="text-sm muted">{b.location_address}</p>
          </div>
          <Badge className={BOOKING_STATUS[b.status]}>{b.status}</Badge>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
          <Item k="Slot" v={`${b.slot_number} · ${b.vehicle_type.toUpperCase()}`} />
          <Item k="Date" v={fmtDate(b.booking_date)} />
          <Item k="Time" v={`${hhmm(b.start_time)} – ${hhmm(b.end_time)}`} />
          <Item k="Duration" v={`${b.duration} h`} />
          <Item k="Hourly price" v={inr(b.hourly_price)} />
          <Item k="Estimated total" v={inr(b.total_price, 2)} />
          {b.vehicle_number && <Item k="Vehicle" v={b.vehicle_number} />}
          <Item k="Booked at" v={fmtDateTime(b.created_at)} />
        </div>
        {avail.data && (
          <div className="mt-5 rounded-xl bg-sky-50 p-3 text-sm text-sky-900 dark:bg-sky-500/10 dark:text-sky-200">
            Database updated: {b.location_name} now shows <b>{avail.data.availability.available}</b> available and <b>{avail.data.availability.reserved}</b> reserved spaces.
          </div>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          <a className="btn btn-secondary" href={directionsUrl(b.latitude, b.longitude)} target="_blank" rel="noreferrer"><ExternalLink className="size-4" /> Get directions</a>
          <Link className="btn btn-secondary" to="/app/bookings">My bookings</Link>
          {active && <button className="btn btn-danger ml-auto" onClick={() => setAsk(true)}>Cancel booking</button>}
        </div>
        <div className="mt-4"><DataNote>{b.price_note}</DataNote></div>
      </Card>
      <ConfirmDialog open={ask} onClose={() => setAsk(false)} onConfirm={() => cancel.mutate()} loading={cancel.isPending} danger
        title="Cancel this booking?" confirmLabel="Yes, cancel" message={`Slot ${b.slot_number} at ${b.location_name} will be released for other drivers.`} />
    </div>
  )
}

function Item({ k, v }: { k: string; v: string }) {
  return <div><p className="text-xs muted">{k}</p><p className="font-semibold">{v}</p></div>
}
