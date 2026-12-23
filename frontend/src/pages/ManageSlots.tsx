import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { History, Plus, SquareParking } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import SlotGrid, { SlotLegend } from '../components/SlotGrid'
import { Card, ErrorState, Field, Modal, PageHeader, Skeleton, Spinner } from '../components/ui'
import { api, errorMessage } from '../services/api'
import type { Slot } from '../types'
import { fmtDateTime, hhmm, SLOT } from '../utils/format'

export default function ManageSlots() {
  const qc = useQueryClient()
  const locs = useQuery({ queryKey: ['locations', 'all'], queryFn: () => api.locations({ sort: 'name', page_size: 200 }) })
  const [locId, setLocId] = useState<number | null>(null)
  const [vtype, setVtype] = useState('')
  const [status, setStatus] = useState('')
  const [sel, setSel] = useState<Slot | null>(null)
  const [add, setAdd] = useState({ vehicle_type: 'car', count: 2 })
  useEffect(() => { if (locId == null && locs.data?.items.length) setLocId(locs.data.items[0].id) }, [locs.data, locId])
  const slots = useQuery({ queryKey: ['slots', locId, 'admin'], queryFn: () => api.slots(locId!), enabled: locId != null, refetchInterval: 5000 })
  const history = useQuery({ queryKey: ['slot-history', sel?.id], queryFn: () => api.slotHistory(sel!.id), enabled: !!sel })
  const update = useMutation({
    mutationFn: (body: { status?: string; vehicle_type?: string }) => api.updateSlot(sel!.id, body),
    onSuccess: (s) => { toast.success(`Slot ${s.slot_number} updated`); setSel(s); qc.invalidateQueries() },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const create = useMutation({
    mutationFn: () => api.createSlots(locId!, add),
    onSuccess: (s) => { toast.success(`${s.length} slot(s) created`); qc.invalidateQueries() },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const filtered = (slots.data ?? []).filter((s) => (!vtype || s.vehicle_type === vtype) && (!status || s.status === status))

  return (
    <div className="space-y-5">
      <PageHeader title="Parking Slots" icon={<SquareParking className="size-5" />} subtitle="Create bays, enable/disable them, update status and audit each slot's history." />
      <div className="card grid gap-4 p-5 md:grid-cols-5">
        <Field label="Facility"><select className="input" value={locId ?? ''} onChange={(e) => setLocId(Number(e.target.value))}>{locs.data?.items.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>
        <Field label="Vehicle category"><select className="input" value={vtype} onChange={(e) => setVtype(e.target.value)}><option value="">All</option><option value="car">Car</option><option value="bike">Bike</option><option value="ev">EV</option></select></Field>
        <Field label="Status"><select className="input" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option>{Object.keys(SLOT).map((s) => <option key={s}>{s}</option>)}</select></Field>
        <Field label="Add slots"><div className="flex gap-2"><select className="input" value={add.vehicle_type} onChange={(e) => setAdd({ ...add, vehicle_type: e.target.value })}><option value="car">Car</option><option value="bike">Bike</option><option value="ev">EV</option></select><input className="input w-20" type="number" min={1} max={100} value={add.count} onChange={(e) => setAdd({ ...add, count: Number(e.target.value) })} /></div></Field>
        <div className="flex items-end"><button className="btn btn-primary w-full" disabled={!locId || create.isPending} onClick={() => create.mutate()}>{create.isPending ? <Spinner /> : <Plus className="size-4" />} Create</button></div>
      </div>
      <Card title={`${filtered.length} slot(s)`} subtitle="Click a slot to manage it" action={<SlotLegend />}>
        {slots.isError ? <ErrorState message={errorMessage(slots.error)} /> : slots.isLoading ? <Skeleton className="h-60" /> : <SlotGrid slots={filtered} adminMode selectedId={sel?.id} onSelect={setSel} />}
      </Card>
      <Modal open={!!sel} onClose={() => setSel(null)} title={`Slot ${sel?.slot_number} · ${sel?.location_name}`}>
        {sel && (
          <div className="space-y-5">
            <p className="text-sm">Current status: <b>{SLOT[sel.status].label}</b> · category <b>{sel.vehicle_type.toUpperCase()}</b></p>
            {sel.booking && <p className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900 dark:bg-blue-500/10 dark:text-blue-200">Held by booking <b>{sel.booking.booking_reference}</b> ({sel.booking.driver_name}) {sel.booking.booking_date} {hhmm(sel.booking.start_time)}–{hhmm(sel.booking.end_time)}</p>}
            <div>
              <p className="label">Set status</p>
              <div className="flex flex-wrap gap-2">
                {(['available', 'occupied', 'disabled'] as const).map((s) => (
                  <button key={s} className="btn btn-secondary btn-sm" disabled={sel.status === s || update.isPending} onClick={() => update.mutate({ status: s })}>
                    {s === 'available' ? (sel.status === 'disabled' ? 'Enable' : 'Mark available (vehicle exit)') : s === 'occupied' ? 'Mark occupied (vehicle entry)' : 'Disable'}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs muted">Reserved status is only set through bookings, keeping slots and bookings consistent.</p>
            </div>
            <div>
              <p className="label">Vehicle category</p>
              <div className="flex gap-2">{(['car', 'bike', 'ev'] as const).map((t) => <button key={t} className="btn btn-secondary btn-sm" disabled={sel.vehicle_type === t || update.isPending} onClick={() => update.mutate({ vehicle_type: t })}>{t.toUpperCase()}</button>)}</div>
            </div>
            <div>
              <p className="label flex items-center gap-1"><History className="size-3.5" /> Slot history</p>
              <ul className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
                {history.data?.events.length === 0 && <li className="muted">No recorded events.</li>}
                {history.data?.events.map((e) => <li key={e.id} className="flex justify-between gap-3"><span><b>{e.event_type}</b> · {e.source}{e.details && ` · ${e.details}`}</span><span className="shrink-0 muted">{fmtDateTime(e.timestamp)}</span></li>)}
              </ul>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
