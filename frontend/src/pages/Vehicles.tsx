import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BatteryCharging, Bike, Car, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Card, ConfirmDialog, EmptyState, ErrorState, Field, PageHeader, Skeleton, Spinner } from '../components/ui'
import { api, errorMessage } from '../services/api'
import type { Vehicle } from '../types'

const ICON = { car: Car, bike: Bike, ev: BatteryCharging }

export default function Vehicles() {
  const qc = useQueryClient()
  const list = useQuery({ queryKey: ['vehicles'], queryFn: api.vehicles })
  const [form, setForm] = useState({ vehicle_type: 'car', vehicle_number: '', nickname: '' })
  const [del, setDel] = useState<Vehicle | null>(null)
  const add = useMutation({
    mutationFn: () => api.addVehicle({ ...form, nickname: form.nickname || undefined }),
    onSuccess: () => { toast.success('Vehicle added'); setForm({ vehicle_type: 'car', vehicle_number: '', nickname: '' }); qc.invalidateQueries({ queryKey: ['vehicles'] }) },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteVehicle(id),
    onSuccess: () => { toast.success('Vehicle removed'); setDel(null); qc.invalidateQueries({ queryKey: ['vehicles'] }) },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const submit = (e: FormEvent) => { e.preventDefault(); add.mutate() }

  return (
    <div className="space-y-6">
      <PageHeader title="My Vehicles" icon={<Car className="size-5" />} subtitle="Saved vehicles are matched to compatible bays when you book." />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="grid gap-4 sm:grid-cols-2">
          {list.isLoading ? <Skeleton className="h-32" /> : list.isError ? <ErrorState message={errorMessage(list.error)} /> : !list.data?.length ? (
            <div className="card sm:col-span-2"><EmptyState title="No vehicles yet" description="Add your car, bike or EV to speed up bookings." /></div>
          ) : list.data.map((v) => {
            const I = ICON[v.vehicle_type]
            return (
              <div key={v.id} className="card flex items-center gap-4 p-5">
                <div className="rounded-2xl bg-navy-700/5 p-3 text-navy-700 dark:bg-emerald-400/10 dark:text-emerald-300"><I className="size-6" /></div>
                <div className="flex-1"><p className="font-mono text-lg font-semibold">{v.vehicle_number}</p><p className="text-sm capitalize muted">{v.nickname ?? v.vehicle_type} · {v.vehicle_type}</p></div>
                <button className="btn btn-ghost btn-sm text-red-600" onClick={() => setDel(v)} aria-label={`Remove ${v.vehicle_number}`}><Trash2 className="size-4" /></button>
              </div>
            )
          })}
        </div>
        <Card title="Add vehicle">
          <form className="space-y-4" onSubmit={submit}>
            <Field label="Type">
              <select className="input" value={form.vehicle_type} onChange={(e) => setForm({ ...form, vehicle_type: e.target.value })}>
                <option value="car">Car</option><option value="bike">Bike / two-wheeler</option><option value="ev">Electric vehicle (EV)</option>
              </select>
            </Field>
            <Field label="Registration number" hint="e.g. KA 01 AB 1234"><input className="input uppercase" required minLength={4} value={form.vehicle_number} onChange={(e) => setForm({ ...form, vehicle_number: e.target.value })} /></Field>
            <Field label="Nickname (optional)"><input className="input" value={form.nickname} onChange={(e) => setForm({ ...form, nickname: e.target.value })} /></Field>
            <button className="btn btn-primary w-full" disabled={add.isPending || form.vehicle_number.length < 4}>{add.isPending ? <Spinner /> : <Plus className="size-4" />} Add vehicle</button>
          </form>
        </Card>
      </div>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={() => del && remove.mutate(del.id)} danger loading={remove.isPending}
        title="Remove vehicle?" confirmLabel="Remove" message={`${del?.vehicle_number} will be removed from your profile.`} />
    </div>
  )
}
