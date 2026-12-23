import { useQuery } from '@tanstack/react-query'
import { Clock3, Fuel, IndianRupee, Leaf, Route } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Card, DataNote, Field, PageHeader, StatCard } from '../components/ui'
import { api } from '../services/api'
import { inr } from '../utils/format'

const FIELDS = [
  { k: 'search_time_without_min', label: 'Search time without app (min)', step: 1 },
  { k: 'search_time_with_min', label: 'Search time with ParkSmart AI (min)', step: 1 },
  { k: 'cruising_speed_kmh', label: 'Average cruising speed (km/h)', step: 1 },
  { k: 'fuel_consumption_l_per_100km', label: 'Fuel use while cruising (L/100 km)', step: 0.5 },
  { k: 'fuel_price_per_l', label: 'Fuel price (₹/L)', step: 0.5 },
  { k: 'trips_per_month', label: 'Trips per month', step: 1 },
] as const

export default function Savings() {
  const defaults = useQuery({ queryKey: ['savings-defaults'], queryFn: api.savingsDefaults })
  const [form, setForm] = useState<Record<string, number>>({ search_time_without_min: 15, search_time_with_min: 4, cruising_speed_kmh: 12, fuel_consumption_l_per_100km: 9, fuel_price_per_l: 102.9, trips_per_month: 20 })
  useEffect(() => { if (defaults.data) setForm((f) => ({ ...f, ...defaults.data })) }, [defaults.data])
  const res = useQuery({ queryKey: ['savings', form], queryFn: () => api.savings(form), placeholderData: (p) => p })
  const r = res.data

  return (
    <div className="space-y-6">
      <PageHeader title="Smart Search Savings" icon={<Fuel className="size-5" />} subtitle="Estimate the time and fuel you could save by not circling for parking." />
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <Card title="Assumptions" subtitle="All values are editable assumptions">
          <div className="space-y-4">
            {FIELDS.map((f) => (
              <Field key={f.k} label={f.label}>
                <input className="input" type="number" min={0} step={f.step} value={form[f.k] ?? 0} onChange={(e) => setForm({ ...form, [f.k]: Number(e.target.value) })} />
              </Field>
            ))}
          </div>
        </Card>
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Time saved / trip" value={`${r?.per_trip.time_saved_min ?? '–'} min`} icon={<Clock3 className="size-4" />} tone="blue" hint={`${r?.monthly.time_saved_min ?? '–'} min per month`} />
            <StatCard label="Distance avoided" value={`${r?.per_trip.distance_avoided_km ?? '–'} km`} icon={<Route className="size-4" />} tone="cyan" hint={`${r?.monthly.distance_avoided_km ?? '–'} km per month`} />
            <StatCard label="Fuel saved" value={`${r?.per_trip.fuel_saved_l ?? '–'} L`} icon={<Fuel className="size-4" />} tone="amber" hint={`${r?.monthly.fuel_saved_l ?? '–'} L per month`} />
            <StatCard label="Money saved" value={r ? inr(r.per_trip.money_saved, 2) : '–'} icon={<IndianRupee className="size-4" />} tone="emerald" hint={r ? `${inr(r.monthly.money_saved)} / month · ${inr(r.yearly.money_saved)} / year` : ''} />
          </div>
          <Card title="Transparent formulas">
            <ol className="list-decimal space-y-1.5 pl-5 text-sm">{r?.formulas.map((f) => <li key={f}>{f}</li>)}</ol>
            {r && <p className="mt-4 flex items-center gap-2 text-sm"><Leaf className="size-4 text-emerald-500" /> Illustrative CO₂ avoided: ~{r.per_trip.co2_avoided_kg} kg per trip ({r.yearly.co2_avoided_kg} kg/year)</p>}
            <div className="mt-4"><DataNote kind="estimate">{r?.disclaimer ?? 'Estimates only.'}</DataNote></div>
          </Card>
        </div>
      </div>
    </div>
  )
}
