import { useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowRight, CheckCircle2, Circle, ExternalLink, Play, Presentation } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Card, DataNote, PageHeader, Spinner } from '../components/ui'
import { api, errorMessage } from '../services/api'
import { DEMO_CITY } from '../config/city'
import { inr } from '../utils/format'

interface Step {
  title: string
  say: string
  link?: { to: string; label: string }
  action?: { label: string; run: () => Promise<ReactNode> }
}

export default function LiveDemo() {
  const qc = useQueryClient()
  const dest = useQuery({ queryKey: ['destinations'], queryFn: api.destinations })
  const [done, setDone] = useState<Record<number, boolean>>({})
  const [results, setResults] = useState<Record<number, ReactNode>>({})
  const [busy, setBusy] = useState<number | null>(null)
  const mg = dest.data?.destinations.find((d) => d.name === DEMO_CITY.defaultDestination.name) ?? dest.data?.destinations[0]

  const steps: Step[] = [
    { title: 'Open the landing page', say: 'ParkSmart AI – Find Smart. Park Easy. Explain the problem: drivers circle for parking because availability is invisible.', link: { to: '/', label: 'Open landing page' } },
    {
      title: 'Show the city-wide live picture', say: 'All counts come from the backend database (demo data, labelled as such).', link: { to: '/admin', label: 'Command center' },
      action: { label: 'Fetch summary', run: async () => { const s = await api.summary(); return `${s.locations} facilities · ${s.available}/${s.total} spaces free · ${s.occupancy_pct}% occupied` } },
    },
    {
      title: `Search near a destination${mg ? ` (${mg.name})` : ''}`, say: 'Driver enters a destination; facilities are filtered and sorted by distance, price and availability.', link: { to: '/app/find', label: 'Find parking' },
    },
    {
      title: 'AI recommendation with explanation', say: 'Weighted score: availability 40%, distance 35%, price 25%. Every result explains why it ranked where it did.', link: { to: '/app/recommendations', label: 'AI recommendations' },
      action: mg && { label: 'Run recommendation', run: async () => {
        const r = await api.recommend({ lat: mg.latitude, lng: mg.longitude, vehicle_type: 'car', arrival_in_min: 20 })
        const top = r.results[0]
        return top ? `#1 ${top.name} – score ${top.score.toFixed(2)}, ${top.distance_km} km, ${inr(top.hourly_price)}/h. ${top.explanation}` : 'No facility within range.'
      } },
    },
    {
      title: 'Availability prediction (15/30/60 min)', say: 'RandomForest trained on time-aware split; show honest metrics vs baselines, not just a number.', link: { to: '/app/predictions', label: 'AI predictions' },
      action: { label: 'Fetch forecasts', run: async () => { const p = await api.predictions(); return p.items.slice(0, 3).map((f) => `${f.location_name}: ${f.horizons.map((h) => `+${h.minutes}m ≈ ${h.predicted_available}`).join(', ')}`).join(' | ') + ` (${p.method})` } },
    },
    { title: 'Select a slot and book', say: 'Visual slot grid → confirm. The backend uses a lock, an overlap check and a conditional update, so a slot can never be double-booked.', link: { to: '/app/find', label: 'Pick a facility → Book' } },
    { title: 'Demand heatmap & arrival intelligence', say: 'Colour-coded demand with text labels, plus "probability the facility is full when you arrive".', link: { to: '/app/heatmap', label: 'Demand heatmap' } },
    {
      title: 'Trigger a simulation event', say: 'Software-only events (no sensors). Watch the map and dashboard react.', link: { to: '/admin/simulation', label: 'Simulation' },
      action: { label: 'Simulate 6 vehicle entries', run: async () => { const r = await api.simEvent({ event_type: 'vehicle_entry', count: 6 }); qc.invalidateQueries(); return `Applied – ${r.count} simulated entries recorded as source=simulation.` } },
    },
    {
      title: 'What-if: with vs without AI', say: 'Mall surge scenario – compare search time and failed attempts with and without guidance. Clearly simulated.', link: { to: '/admin/simulation', label: 'What-if simulator' },
      action: { label: 'Run mall surge (sandbox)', run: async () => {
        const r = await api.runScenario({ scenario_type: 'mall_surge', seed: 42 })
        return `Avg search time ${r.without_ai.avg_search_time_min} → ${r.with_ai.avg_search_time_min} min; failed attempts ${r.without_ai.failed_attempts} → ${r.with_ai.failed_attempts}. ${r.expected_impact}`
      } },
    },
    { title: 'Analytics, savings & limitations', say: 'Peak hours, utilisation, reports/CSV, savings estimator — and close with the honest limitations and future work (real sensor integration).', link: { to: '/admin/analytics', label: 'Analytics' } },
  ]

  const run = async (i: number, s: Step) => {
    if (!s.action) return
    setBusy(i)
    try { setResults({ ...results, [i]: await s.action.run() }); setDone({ ...done, [i]: true }) }
    catch (e) { toast.error(errorMessage(e)) }
    finally { setBusy(null) }
  }
  const count = Object.values(done).filter(Boolean).length

  return (
    <div className="space-y-6">
      <PageHeader title="Live demo mode" icon={<Presentation className="size-5" />} subtitle={`A 10-step guided walkthrough for judges. ${count}/10 completed.`}
        actions={<button className="btn btn-secondary" onClick={() => { setDone({}); setResults({}) }}>Restart checklist</button>} />
      <DataNote kind="simulated">Every step uses the real backend. Facilities and history are synthetic demonstration data; nothing represents verified real-time availability. Use Simulation → Reset demo data before presenting for a deterministic state.</DataNote>
      <ol className="space-y-3">
        {steps.map((s, i) => (
          <li key={s.title}>
            <Card>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                <button aria-label={done[i] ? 'Mark not done' : 'Mark done'} onClick={() => setDone({ ...done, [i]: !done[i] })} className="mt-0.5 shrink-0">
                  {done[i] ? <CheckCircle2 className="size-6 text-emerald-500" /> : <Circle className="size-6 text-slate-300 dark:text-slate-600" />}
                </button>
                <div className="min-w-0 flex-1">
                  <p className={clsx('font-semibold', done[i] && 'text-slate-500 dark:text-slate-400')}><span className="mr-2 text-xs font-bold text-sky-600 dark:text-emerald-400">STEP {i + 1}</span>{s.title}</p>
                  <p className="mt-1 text-sm muted">{s.say}</p>
                  {results[i] && <p className="mt-2 rounded-lg bg-slate-50 p-2.5 text-sm dark:bg-white/5">{results[i]}</p>}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {s.action && <button className="btn btn-primary btn-sm" disabled={busy === i} onClick={() => run(i, s)}>{busy === i ? <Spinner /> : <Play className="size-3.5" />}{s.action.label}</button>}
                  {s.link && (() => {
                    // Driver steps open the driver portal in a new tab: it has its own login, separate from this admin session.
                    const external = s.link.to === '/' || s.link.to.startsWith('/app')
                    return (
                      <Link to={s.link.to} target={external ? '_blank' : undefined} onClick={() => setDone({ ...done, [i]: true })} className="btn btn-secondary btn-sm"
                        title={s.link.to.startsWith('/app') ? 'Opens the driver portal in a new tab (log in as a driver there)' : undefined}>
                        {s.link.label}{s.link.to.startsWith('/app') && ' (driver portal)'}{external ? <ExternalLink className="size-3.5" /> : <ArrowRight className="size-3.5" />}
                      </Link>
                    )
                  })()}
                </div>
              </div>
            </Card>
          </li>
        ))}
      </ol>
    </div>
  )
}
