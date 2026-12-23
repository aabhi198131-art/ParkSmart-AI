import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MapPinned, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Badge, ConfirmDialog, DemandBadge, EmptyState, ErrorState, Field, Modal, PageHeader, Skeleton, Spinner } from '../components/ui'
import { api, errorMessage } from '../services/api'
import type { ParkingLocation } from '../types'
import { DEMO_CITY } from '../config/city'
import { hhmm, inr } from '../utils/format'

type Form = {
  name: string; address: string; city: string; latitude: string; longitude: string; hourly_price: string; bike_hourly_price: string
  opening_time: string; closing_time: string; ev_charging: boolean; ev_charger_status: string; status: string; category: string
  car_slots: string; bike_slots: string; ev_slots: string; total_capacity: string
}
const EMPTY: Form = { name: '', address: '', city: DEMO_CITY.name, latitude: String(DEMO_CITY.centre[0]), longitude: String(DEMO_CITY.centre[1]), hourly_price: '40', bike_hourly_price: '15', opening_time: '06:00', closing_time: '23:00', ev_charging: false, ev_charger_status: 'none', status: 'active', category: 'general', car_slots: '10', bike_slots: '4', ev_slots: '0', total_capacity: '' }

export default function ManageLocations() {
  const qc = useQueryClient()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [editing, setEditing] = useState<ParkingLocation | 'new' | null>(null)
  const [form, setForm] = useState<Form>(EMPTY)
  const [toDelete, setToDelete] = useState<ParkingLocation | null>(null)
  const list = useQuery({ queryKey: ['locations', 'admin', q, status], queryFn: () => api.locations({ q: q || undefined, status: status || undefined, sort: 'name', page_size: 200 }), refetchInterval: 15000 })

  const open = (l: ParkingLocation | 'new') => {
    setEditing(l)
    setForm(l === 'new' ? EMPTY : {
      name: l.name, address: l.address, city: l.city, latitude: String(l.latitude), longitude: String(l.longitude), hourly_price: String(l.hourly_price),
      bike_hourly_price: String(l.bike_hourly_price), opening_time: hhmm(l.opening_time), closing_time: hhmm(l.closing_time), ev_charging: l.ev_charging,
      ev_charger_status: l.ev_charger_status, status: l.status, category: l.category, car_slots: '', bike_slots: '', ev_slots: '', total_capacity: String(l.total_capacity),
    })
  }
  const save = useMutation({
    mutationFn: () => {
      const base = { name: form.name, address: form.address, city: form.city, latitude: Number(form.latitude), longitude: Number(form.longitude),
        hourly_price: Number(form.hourly_price), bike_hourly_price: Number(form.bike_hourly_price), opening_time: form.opening_time, closing_time: form.closing_time,
        ev_charging: form.ev_charging, ev_charger_status: form.ev_charging ? (form.ev_charger_status === 'none' ? 'operational' : form.ev_charger_status) : 'none', status: form.status, category: form.category }
      return editing === 'new'
        ? api.createLocation({ ...base, car_slots: Number(form.car_slots), bike_slots: Number(form.bike_slots), ev_slots: Number(form.ev_slots) })
        : api.updateLocation((editing as ParkingLocation).id, { ...base, total_capacity: Number(form.total_capacity) })
    },
    onSuccess: () => { toast.success(editing === 'new' ? 'Facility created' : 'Facility updated'); setEditing(null); qc.invalidateQueries() },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const remove = useMutation({
    mutationFn: ({ id, force }: { id: number; force: boolean }) => api.deleteLocation(id, force),
    onSuccess: () => { toast.success('Facility deleted'); setToDelete(null); qc.invalidateQueries() },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value })

  return (
    <div className="space-y-5">
      <PageHeader title="Parking Locations" icon={<MapPinned className="size-5" />} subtitle="Create, edit and retire facilities; manage prices, capacity, hours and EV support."
        actions={<button className="btn btn-primary" onClick={() => open('new')}><Plus className="size-4" /> Add facility</button>} />
      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-60 flex-1"><Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" /><input className="input pl-9" placeholder="Search facilities…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="input w-44" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status filter"><option value="">All statuses</option><option value="active">Active</option><option value="maintenance">Maintenance</option><option value="closed">Closed</option></select>
      </div>
      {list.isError ? <ErrorState message={errorMessage(list.error)} onRetry={list.refetch} /> : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="table-head"><tr><th className="px-4 py-3">Facility</th><th className="px-3 py-3">Status</th><th className="px-3 py-3 text-right">Capacity</th><th className="px-3 py-3 text-right">Free</th><th className="px-3 py-3">Demand</th><th className="px-3 py-3 text-right">Car / Bike ₹/h</th><th className="px-3 py-3">Hours</th><th className="px-3 py-3">Vehicles</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
            <tbody>
              {list.isLoading && <tr><td colSpan={9} className="p-4"><Skeleton className="h-40" /></td></tr>}
              {list.data?.items.length === 0 && <tr><td colSpan={9}><EmptyState title="No facilities match" /></td></tr>}
              {list.data?.items.map((l) => (
                <tr key={l.id} className="table-row">
                  <td className="px-4 py-3"><p className="font-medium">{l.name}</p><p className="max-w-64 truncate text-xs muted">{l.address}</p></td>
                  <td className="px-3 py-3"><Badge className={l.status === 'active' ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300' : 'bg-slate-200 text-slate-700 ring-slate-500/20'}>{l.status}</Badge></td>
                  <td className="px-3 py-3 text-right tabular-nums">{l.total_capacity}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{l.availability.available}</td>
                  <td className="px-3 py-3"><DemandBadge level={l.availability.demand_level} /></td>
                  <td className="px-3 py-3 text-right tabular-nums">{inr(l.hourly_price)} / {inr(l.bike_hourly_price)}</td>
                  <td className="px-3 py-3 tabular-nums">{hhmm(l.opening_time)}–{hhmm(l.closing_time)}</td>
                  <td className="px-3 py-3 text-xs uppercase">{l.vehicle_types.join(', ')}{l.ev_charging && ` · EV ${l.ev_charger_status}`}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button className="btn btn-ghost btn-sm" onClick={() => open(l)} aria-label={`Edit ${l.name}`}><Pencil className="size-4" /></button>
                    <button className="btn btn-ghost btn-sm text-red-600" onClick={() => setToDelete(l)} aria-label={`Delete ${l.name}`}><Trash2 className="size-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} wide title={editing === 'new' ? 'Add parking facility' : `Edit ${(editing as ParkingLocation | null)?.name ?? ''}`}
        footer={<><button className="btn btn-secondary" onClick={() => setEditing(null)}>Cancel</button><button className="btn btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending && <Spinner />} Save</button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Facility name"><input className="input" value={form.name} onChange={set('name')} /></Field>
          <Field label="City"><input className="input" value={form.city} onChange={set('city')} /></Field>
          <div className="sm:col-span-2"><Field label="Address"><input className="input" value={form.address} onChange={set('address')} /></Field></div>
          <Field label="Latitude"><input className="input" type="number" step="0.0001" value={form.latitude} onChange={set('latitude')} /></Field>
          <Field label="Longitude"><input className="input" type="number" step="0.0001" value={form.longitude} onChange={set('longitude')} /></Field>
          <Field label="Car / EV price (₹/hour)"><input className="input" type="number" min={0} value={form.hourly_price} onChange={set('hourly_price')} /></Field>
          <Field label="Bike price (₹/hour)"><input className="input" type="number" min={0} value={form.bike_hourly_price} onChange={set('bike_hourly_price')} /></Field>
          <Field label="Opening time"><input className="input" type="time" value={form.opening_time} onChange={set('opening_time')} /></Field>
          <Field label="Closing time"><input className="input" type="time" value={form.closing_time} onChange={set('closing_time')} /></Field>
          <Field label="Status"><select className="input" value={form.status} onChange={set('status')}><option value="active">Active</option><option value="maintenance">Maintenance</option><option value="closed">Closed</option></select></Field>
          <Field label="Demand profile category" hint="Used for forecasts when no history exists"><select className="input" value={form.category} onChange={set('category')}>{['general', 'business', 'mall', 'commuter', 'station', 'retail'].map((c) => <option key={c}>{c}</option>)}</select></Field>
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={form.ev_charging} onChange={set('ev_charging')} className="accent-emerald-500" /> EV charging available</label>
          {form.ev_charging && <Field label="Charger status"><select className="input" value={form.ev_charger_status} onChange={set('ev_charger_status')}><option value="operational">Operational</option><option value="maintenance">Maintenance</option></select></Field>}
          {editing === 'new' ? (
            <div className="grid grid-cols-3 gap-3 sm:col-span-2">
              <Field label="Car slots"><input className="input" type="number" min={0} value={form.car_slots} onChange={set('car_slots')} /></Field>
              <Field label="Bike slots"><input className="input" type="number" min={0} value={form.bike_slots} onChange={set('bike_slots')} /></Field>
              <Field label="EV slots"><input className="input" type="number" min={0} value={form.ev_slots} onChange={set('ev_slots')} disabled={!form.ev_charging} /></Field>
            </div>
          ) : (
            <Field label="Total capacity" hint="Increasing adds car bays; decreasing removes only free bays without bookings (never below occupied + reserved).">
              <input className="input" type="number" min={1} value={form.total_capacity} onChange={set('total_capacity')} />
            </Field>
          )}
        </div>
      </Modal>
      <ConfirmDialog open={!!toDelete} onClose={() => setToDelete(null)} danger loading={remove.isPending} confirmLabel="Delete facility"
        onConfirm={() => toDelete && remove.mutate({ id: toDelete.id, force: false })} title={`Delete ${toDelete?.name}?`}
        message="This removes the facility, its slots and its history. Facilities with active bookings cannot be deleted until those bookings are cancelled." />
    </div>
  )
}
