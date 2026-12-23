import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CalendarCheck, Info } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import SlotGrid, { SlotLegend } from '../components/SlotGrid'
import { Card, ConfirmDialog, DataNote, EmptyState, ErrorState, Field, PageHeader, Skeleton } from '../components/ui'
import { api, errorMessage } from '../services/api'
import type { Slot } from '../types'
import { hhmm, hoursBetween, inr, isoDate, toHHMM } from '../utils/format'

function defaultWindow() {
  const s = new Date(Math.ceil(Date.now() / (15 * 60000)) * 15 * 60000)
  const e = new Date(s.getTime() + 2 * 3600000)
  return { start: toHHMM(s), end: e.getDate() === s.getDate() ? toHHMM(e) : '23:59' }
}

export default function SlotSelection() {
  const id = Number(useParams().id)
  const [sp] = useSearchParams()
  const nav = useNavigate()
  const qc = useQueryClient()
  const dw = defaultWindow()
  const [date, setDate] = useState(sp.get('date') ?? isoDate())
  const [start, setStart] = useState(sp.get('start') ?? dw.start)
  const [end, setEnd] = useState(sp.get('end') ?? dw.end)
  const [vehicleId, setVehicleId] = useState<number | ''>('')
  const [selected, setSelected] = useState<Slot | null>(null)
  const [confirm, setConfirm] = useState(false)

  const loc = useQuery({ queryKey: ['location', id], queryFn: () => api.location(id) })
  const vehicles = useQuery({ queryKey: ['vehicles'], queryFn: api.vehicles })
  const windowValid = end > start && hoursBetween(start, end) >= 0.5
  const slots = useQuery({
    queryKey: ['slots', id, date, start, end],
    queryFn: () => api.slots(id, windowValid ? { booking_date: date, start_time: start, end_time: end } : { booking_date: date }),
    refetchInterval: 8000,
  })
  const vehicle = vehicles.data?.find((v) => v.id === vehicleId)
  const compatible = (s: Slot) => !vehicle || (s.vehicle_type === 'bike' ? vehicle.vehicle_type === 'bike' : s.vehicle_type === 'ev' ? vehicle.vehicle_type === 'ev' : vehicle.vehicle_type !== 'bike')
  const visibleSlots = useMemo(() => (slots.data ?? []).map((s) => (compatible(s) ? s : { ...s, bookable: false, unavailable_reason: 'Not compatible with your vehicle' })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slots.data, vehicleId])

  const hours = windowValid ? hoursBetween(start, end) : 0
  const rate = selected && loc.data ? (selected.vehicle_type === 'bike' ? loc.data.bike_hourly_price : loc.data.hourly_price) : 0
  const outsideHours = loc.data && (start < hhmm(loc.data.opening_time) || end > hhmm(loc.data.closing_time))

  const book = useMutation({
    mutationFn: () => api.createBooking({ slot_id: selected!.id, booking_date: date, start_time: start, end_time: end, vehicle_id: vehicleId || null }),
    onSuccess: (b) => {
      toast.success(`Booking ${b.booking_reference} confirmed!`)
      qc.invalidateQueries()
      nav(`/app/bookings/${b.id}`)
    },
    onError: (e) => {
      toast.error(errorMessage(e))
      setConfirm(false)
      setSelected(null)
      slots.refetch()
    },
  })

  if (loc.isError) return <ErrorState message={errorMessage(loc.error)} />
  const free = visibleSlots.filter((s) => s.bookable).length

  return (
    <div className="space-y-6">
      <Link to={`/app/parking/${id}`} className="inline-flex items-center gap-1 text-sm muted hover:text-slate-900 dark:hover:text-white"><ArrowLeft className="size-4" /> Facility details</Link>
      <PageHeader title={loc.data ? `Book at ${loc.data.name}` : 'Book a slot'} subtitle="Choose your time window, then pick an available (green) bay." />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card title="1 · When are you parking?">
            <div className="grid gap-4 sm:grid-cols-4">
              <Field label="Date"><input className="input" type="date" min={isoDate()} value={date} onChange={(e) => { setDate(e.target.value); setSelected(null) }} /></Field>
              <Field label="Start time"><input className="input" type="time" step={900} value={start} onChange={(e) => { setStart(e.target.value); setSelected(null) }} /></Field>
              <Field label="End time" error={!windowValid ? 'Minimum 30 minutes, end after start' : undefined}><input className="input" type="time" step={900} value={end} onChange={(e) => { setEnd(e.target.value); setSelected(null) }} /></Field>
              <Field label="Vehicle">
                <select className="input" value={vehicleId} onChange={(e) => { setVehicleId(e.target.value ? Number(e.target.value) : ''); setSelected(null) }}>
                  <option value="">Not specified</option>
                  {vehicles.data?.map((v) => <option key={v.id} value={v.id}>{v.vehicle_number} ({v.vehicle_type})</option>)}
                </select>
              </Field>
            </div>
            {outsideHours && <p className="mt-3 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300"><Info className="size-3.5" />This facility operates {hhmm(loc.data!.opening_time)}–{hhmm(loc.data!.closing_time)}. The server will reject windows outside these hours.</p>}
          </Card>

          <Card title="2 · Select your slot" subtitle={slots.data ? `${free} bookable slot(s) for this window` : 'Loading…'} action={<SlotLegend />}>
            {slots.isLoading ? <Skeleton className="h-60" /> : slots.isError ? <ErrorState message={errorMessage(slots.error)} onRetry={slots.refetch} /> :
              free === 0 ? (
                <><EmptyState title="No slots available for this window" description="Try another time, or see AI recommendations for nearby alternatives." action={<Link to="/app/recommendations" className="btn btn-secondary">See alternatives</Link>} />
                  <SlotGrid slots={visibleSlots} /></>
              ) : <SlotGrid slots={visibleSlots} selectedId={selected?.id} onSelect={setSelected} />}
          </Card>
        </div>

        <div className="lg:sticky lg:top-20 lg:self-start">
          <Card title="3 · Booking summary">
            {selected ? (
              <dl className="space-y-2 text-sm">
                <Row k="Facility" v={loc.data?.name} />
                <Row k="Slot" v={`${selected.slot_number} (${selected.vehicle_type.toUpperCase()})`} />
                <Row k="Date" v={date} />
                <Row k="Time" v={`${start} – ${end}`} />
                <Row k="Duration" v={`${hours.toFixed(2)} h`} />
                <Row k="Hourly price" v={inr(rate)} />
                <div className="flex items-center justify-between border-t border-slate-100 pt-3 dark:border-white/5">
                  <dt className="font-semibold">Estimated total</dt><dd className="text-2xl font-bold">{inr(rate * hours, 2)}</dd>
                </div>
              </dl>
            ) : <p className="text-sm muted">Select a green slot to see the estimated charge.</p>}
            <button className="btn btn-primary mt-4 w-full py-3" disabled={!selected || !windowValid || book.isPending} onClick={() => setConfirm(true)}>
              <CalendarCheck className="size-4" /> Confirm booking
            </button>
            <div className="mt-3"><DataNote>Demo amount – no payment is collected. Availability is re-validated on the server.</DataNote></div>
          </Card>
        </div>
      </div>

      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={() => book.mutate()} loading={book.isPending}
        title="Confirm your reservation" confirmLabel="Book slot"
        message={<>Reserve slot <b>{selected?.slot_number}</b> at <b>{loc.data?.name}</b> on <b>{date}</b> from <b>{start}</b> to <b>{end}</b> for an estimated <b>{inr(rate * hours, 2)}</b>?</>} />
    </div>
  )
}

function Row({ k, v }: { k: string; v?: string }) {
  return <div className="flex justify-between gap-3"><dt className="muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
}
