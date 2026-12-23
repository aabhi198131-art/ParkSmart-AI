import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Cog, Save } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Card, DataNote, Field, PageHeader, Skeleton, Spinner } from '../components/ui'
import { api, errorMessage } from '../services/api'

type W = { availability: number; distance: number; price: number }
type T = { moderate: number; high: number; critical: number }

export default function AdminSettings() {
  const qc = useQueryClient()
  const s = useQuery({ queryKey: ['settings'], queryFn: api.settings })
  const [w, setW] = useState<W>({ availability: 0.4, distance: 0.35, price: 0.25 })
  const [t, setT] = useState<T>({ moderate: 50, high: 75, critical: 90 })
  const [misc, setMisc] = useState({ max_search_distance_km: 5, availability_saturation_spaces: 10, pending_booking_expiry_min: 10 })
  const [sav, setSav] = useState<Record<string, number>>({})
  useEffect(() => {
    if (!s.data) return
    setW(s.data.recommendation_weights as W)
    setT(s.data.demand_thresholds as T)
    setMisc({ max_search_distance_km: s.data.max_search_distance_km as number, availability_saturation_spaces: s.data.availability_saturation_spaces as number, pending_booking_expiry_min: s.data.pending_booking_expiry_min as number })
    setSav(s.data.savings_assumptions as Record<string, number>)
  }, [s.data])
  const save = useMutation({
    mutationFn: () => api.updateSettings({ recommendation_weights: w, demand_thresholds: t, ...misc, savings_assumptions: sav }),
    onSuccess: () => { toast.success('Settings saved'); qc.invalidateQueries() },
    onError: (e) => toast.error(errorMessage(e)),
  })
  if (s.isLoading) return <Skeleton className="h-96" />
  const total = w.availability + w.distance + w.price

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" icon={<Cog className="size-5" />} subtitle="Recommendation weights, demand thresholds and prediction/estimation assumptions."
        actions={<button className="btn btn-primary" onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? <Spinner /> : <Save className="size-4" />} Save settings</button>} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Recommendation weights" subtitle="Normalised to 100% when saved">
          <div className="space-y-4">
            {(Object.keys(w) as (keyof W)[]).map((k) => (
              <label key={k} className="block">
                <span className="flex justify-between text-sm"><span className="font-medium capitalize">{k}</span><b>{total ? Math.round((w[k] / total) * 100) : 0}%</b></span>
                <input type="range" min={0} max={1} step={0.05} value={w[k]} onChange={(e) => setW({ ...w, [k]: Number(e.target.value) })} className="w-full accent-emerald-500" />
              </label>
            ))}
            <DataNote>Default: availability 40%, distance 35%, price 25%.</DataNote>
          </div>
        </Card>
        <Card title="Demand classification thresholds" subtitle="Occupancy % at which a facility enters each level">
          <div className="grid grid-cols-3 gap-3">
            {(Object.keys(t) as (keyof T)[]).map((k) => <Field key={k} label={k}><input className="input" type="number" min={1} max={100} value={t[k]} onChange={(e) => setT({ ...t, [k]: Number(e.target.value) })} /></Field>)}
          </div>
          <p className="mt-3 text-xs muted">Low &lt; moderate ≤ high ≤ critical. Must be increasing.</p>
        </Card>
        <Card title="Search & booking">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Max search km"><input className="input" type="number" step={0.5} value={misc.max_search_distance_km} onChange={(e) => setMisc({ ...misc, max_search_distance_km: Number(e.target.value) })} /></Field>
            <Field label="Availability saturation" hint="free spaces = 'enough'"><input className="input" type="number" value={misc.availability_saturation_spaces} onChange={(e) => setMisc({ ...misc, availability_saturation_spaces: Number(e.target.value) })} /></Field>
            <Field label="Pending expiry (min)"><input className="input" type="number" value={misc.pending_booking_expiry_min} onChange={(e) => setMisc({ ...misc, pending_booking_expiry_min: Number(e.target.value) })} /></Field>
          </div>
        </Card>
        <Card title="Savings estimator defaults">
          <div className="grid gap-3 sm:grid-cols-2">
            {Object.entries(sav).map(([k, v]) => <Field key={k} label={k.replaceAll('_', ' ')}><input className="input" type="number" step={0.1} value={v} onChange={(e) => setSav({ ...sav, [k]: Number(e.target.value) })} /></Field>)}
          </div>
        </Card>
      </div>
      <Card title="Prediction model">
        <p className="text-sm muted">Retrain the RandomForest on all history (synthetic + live snapshots) from <b>AI Predictions → Retrain model</b>, or from the command line: <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs dark:bg-white/5">python -m scripts.train_model</code>.</p>
      </Card>
    </div>
  )
}
