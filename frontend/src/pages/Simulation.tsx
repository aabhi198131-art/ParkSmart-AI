import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { FlaskConical, Pause, Play, RotateCcw, SkipForward, Zap } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { GroupedBars } from '../components/charts'
import { Badge, Card, ConfirmDialog, DataNote, Field, PageHeader, Spinner, Tabs } from '../components/ui'
import { api, errorMessage, type ScenarioResult } from '../services/api'
import { fmtTime } from '../utils/format'

const EVENTS = [
  { type: 'vehicle_entry', label: 'Vehicle enters' },
  { type: 'vehicle_exit', label: 'Vehicle exits' },
  { type: 'reservation', label: 'Driver reserves' },
  { type: 'cancellation', label: 'Booking cancelled' },
  { type: 'demand_increase', label: 'Demand +50%' },
  { type: 'demand_decrease', label: 'Demand −40%' },
  { type: 'facility_unavailable', label: 'Facility unavailable' },
  { type: 'facility_available', label: 'Facility restored' },
]

export default function Simulation() {
  const [tab, setTab] = useState<'live' | 'whatif'>('live')
  return (
    <div className="space-y-6">
      <PageHeader title="Simulation" icon={<FlaskConical className="size-5" />} subtitle="Software-only demonstration events and what-if analysis. Nothing here represents real sensor readings."
        actions={<Tabs value={tab} onChange={setTab} tabs={[{ value: 'live', label: 'Live event engine' }, { value: 'whatif', label: 'What-if simulator' }]} />} />
      {tab === 'live' ? <LiveEngine /> : <WhatIf />}
    </div>
  )
}

function LiveEngine() {
  const qc = useQueryClient()
  const status = useQuery({ queryKey: ['sim-status'], queryFn: api.simStatus, refetchInterval: 2000 })
  const locs = useQuery({ queryKey: ['locations', 'all'], queryFn: () => api.locations({ sort: 'name', page_size: 200 }), refetchInterval: 4000 })
  const [cfg, setCfg] = useState({ speed: 1, scenario: 'normal', seed: 42, target: '' })
  const [ev, setEv] = useState({ location_id: '', count: 1 })
  const [confirmReset, setConfirmReset] = useState(false)
  const s = status.data
  const run = (p: Promise<unknown>, msg?: string) => p.then(() => { if (msg) toast.success(msg); qc.invalidateQueries() }).catch((e) => toast.error(errorMessage(e)))
  const reset = useMutation({
    mutationFn: api.simReset,
    onSuccess: (r) => { toast.success(r.message); setConfirmReset(false); qc.invalidateQueries() },
    onError: (e) => toast.error(errorMessage(e)),
  })

  return (
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      <div className="space-y-6">
        <Card title="Engine control" action={s && <Badge className={s.status === 'running' ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300' : s.status === 'paused' ? 'bg-amber-50 text-amber-800 ring-amber-600/20' : undefined}>{s.status}</Badge>}>
          <div className="space-y-4">
            <Field label="Scenario">
              <select className="input" value={cfg.scenario} onChange={(e) => setCfg({ ...cfg, scenario: e.target.value })}>
                <option value="normal">Normal day (follows historical pattern)</option><option value="rush_hour">Rush hour (more entries)</option>
                <option value="evening_exodus">Evening exodus (more exits)</option><option value="event_surge">Event surge at one facility</option>
              </select>
            </Field>
            {cfg.scenario === 'event_surge' && (
              <Field label="Surge facility"><select className="input" value={cfg.target} onChange={(e) => setCfg({ ...cfg, target: e.target.value })}><option value="">Choose…</option>{locs.data?.items.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label={`Speed ×${cfg.speed}`}><input type="range" min={0.5} max={5} step={0.5} value={cfg.speed} onChange={(e) => { const v = Number(e.target.value); setCfg({ ...cfg, speed: v }); if (s?.status === 'running') api.simSpeed(v) }} className="w-full accent-emerald-500" /></Field>
              <Field label="Random seed"><input className="input" type="number" value={cfg.seed} onChange={(e) => setCfg({ ...cfg, seed: Number(e.target.value) })} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {s?.status === 'running' ? (
                <button className="btn btn-secondary" onClick={() => run(api.simPause(), 'Simulation paused')}><Pause className="size-4" /> Pause</button>
              ) : s?.status === 'paused' ? (
                <button className="btn btn-primary" onClick={() => run(api.simResume(), 'Simulation resumed')}><Play className="size-4" /> Resume</button>
              ) : (
                <button className="btn btn-primary" onClick={() => run(api.simStart({ speed: cfg.speed, scenario: cfg.scenario, seed: cfg.seed, target_location_id: cfg.target ? Number(cfg.target) : undefined }), 'Simulation started')}><Play className="size-4" /> Start</button>
              )}
              <button className="btn btn-secondary" onClick={() => run(api.simStep(1), 'One tick executed')}><SkipForward className="size-4" /> Step</button>
              <button className="btn btn-secondary col-span-2 text-red-600" onClick={() => setConfirmReset(true)}><RotateCcw className="size-4" /> Reset demo data</button>
            </div>
            {s && <p className="text-xs muted">Ticks {s.tick_count} · events {s.events_generated} · every {s.tick_interval_seconds}s · seed {s.seed}{s.last_error && ` · last error: ${s.last_error}`}</p>}
          </div>
        </Card>
        <Card title="Trigger a demonstration event">
          <div className="space-y-3">
            <Field label="Facility"><select className="input" value={ev.location_id} onChange={(e) => setEv({ ...ev, location_id: e.target.value })}><option value="">Random facility</option>{locs.data?.items.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>
            <Field label="Vehicles (entry/exit/reserve)"><input className="input" type="number" min={1} max={50} value={ev.count} onChange={(e) => setEv({ ...ev, count: Number(e.target.value) })} /></Field>
            <div className="grid grid-cols-2 gap-2">
              {EVENTS.map((e) => (
                <button key={e.type} className="btn btn-secondary btn-sm justify-start" onClick={() => run(api.simEvent({ event_type: e.type, location_id: ev.location_id ? Number(ev.location_id) : undefined, count: ev.count, percent: e.type === 'demand_increase' ? 50 : e.type === 'demand_decrease' ? 40 : undefined }), `${e.label} – applied`)}>
                  <Zap className="size-3.5 text-amber-500" />{e.label}
                </button>
              ))}
            </div>
          </div>
        </Card>
      </div>
      <div className="space-y-6">
        <Card title="Live facility state" subtitle="Updates every few seconds from the database">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {locs.data?.items.map((l) => (
              <div key={l.id} className="rounded-xl border border-slate-100 p-3 dark:border-white/5">
                <div className="flex items-center justify-between"><p className="truncate text-sm font-semibold">{l.name}</p>{l.status !== 'active' && <Badge className="bg-slate-200 text-slate-700">{l.status}</Badge>}</div>
                <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/5">
                  <div className="bg-red-500" style={{ width: `${(l.availability.occupied / l.availability.total) * 100}%` }} />
                  <div className="border-l-2 border-white bg-blue-500 dark:border-navy-900" style={{ width: `${(l.availability.reserved / l.availability.total) * 100}%` }} />
                </div>
                <p className="mt-1.5 text-xs muted"><b className="text-emerald-600 dark:text-emerald-400">{l.availability.available} free</b> · {l.availability.occupied} occupied · {l.availability.reserved} reserved</p>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Event history" subtitle="Simulation and admin events (source labelled)" padded={false}>
          <ul className="max-h-[480px] divide-y divide-slate-100 overflow-y-auto text-sm dark:divide-white/5">
            {s?.recent_events.length === 0 && <li className="px-5 py-6 text-center muted">No events yet – start the engine or trigger one.</li>}
            {s?.recent_events.map((e, i) => (
              <li key={e.id ?? i} className="flex items-center gap-3 px-5 py-2.5">
                <span className="w-14 shrink-0 font-mono text-xs muted">{fmtTime(e.timestamp)}</span>
                <span className={clsx('w-36 shrink-0 text-xs font-semibold', e.event_type.includes('entry') || e.event_type.includes('increase') ? 'text-red-600 dark:text-red-400' : e.event_type.includes('exit') || e.event_type.includes('decrease') || e.event_type.includes('cancel') ? 'text-emerald-600 dark:text-emerald-400' : 'text-blue-600 dark:text-blue-400')}>{e.event_type.replaceAll('_', ' ')}</span>
                <span className="min-w-0 flex-1 truncate">{e.location_name}{e.slot_number && ` · ${e.slot_number}`}<span className="muted"> {e.details && `– ${e.details}`}</span></span>
                <Badge>{e.source}</Badge>
              </li>
            ))}
          </ul>
        </Card>
        <DataNote kind="simulated">{s?.note}</DataNote>
      </div>
      <ConfirmDialog open={confirmReset} onClose={() => setConfirmReset(false)} onConfirm={() => reset.mutate()} loading={reset.isPending} danger confirmLabel="Reset demo data"
        title="Reset demonstration data?" message="Stops the engine and restores the deterministic seed dataset: users, facilities, slots, history and bookings. Bookings and accounts created since then are removed. The trained ML model is kept." />
    </div>
  )
}

function WhatIf() {
  const qc = useQueryClient()
  const sc = useQuery({ queryKey: ['scenarios'], queryFn: api.scenarios })
  const locs = useQuery({ queryKey: ['locations', 'all'], queryFn: () => api.locations({ sort: 'name', page_size: 200 }) })
  const [p, setP] = useState({ scenario_type: 'mall_surge', location_id: '', drivers: '', demand_increase_pct: '', vehicles_leaving: '', seed: 42 })
  const [result, setResult] = useState<ScenarioResult | null>(null)
  const runIt = useMutation({
    mutationFn: (apply: boolean) => api.runScenario({
      scenario_type: p.scenario_type, location_id: p.location_id ? Number(p.location_id) : undefined, drivers: p.drivers ? Number(p.drivers) : undefined,
      demand_increase_pct: p.demand_increase_pct ? Number(p.demand_increase_pct) : undefined, vehicles_leaving: p.vehicles_leaving ? Number(p.vehicles_leaving) : undefined, seed: p.seed, apply_to_live: apply,
    }),
    onSuccess: (r) => { setResult(r); qc.invalidateQueries(); if (r.applied_events != null) toast.success(`Applied ${r.applied_events} events to the live demo data`) },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const selected = sc.data?.available.find((a) => a.type === p.scenario_type)

  return (
    <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
      <Card title="Scenario">
        <div className="space-y-4">
          <div className="space-y-1.5">
            {sc.data?.available.map((a) => (
              <button key={a.type} onClick={() => setP({ ...p, scenario_type: a.type })} className={clsx('w-full rounded-xl border px-3 py-2 text-left text-sm transition', p.scenario_type === a.type ? 'border-sky-500 bg-sky-50 dark:border-emerald-400 dark:bg-emerald-400/10' : 'border-slate-200 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5')}>
                <p className="font-semibold">{a.name}</p>
              </button>
            ))}
          </div>
          {selected && <p className="text-xs muted">{selected.description}</p>}
          <Field label="Target facility (optional)"><select className="input" value={p.location_id} onChange={(e) => setP({ ...p, location_id: e.target.value })}><option value="">Scenario default</option>{locs.data?.items.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Drivers"><input className="input" type="number" min={1} placeholder="auto" value={p.drivers} onChange={(e) => setP({ ...p, drivers: e.target.value })} /></Field>
            <Field label="Demand +%"><input className="input" type="number" min={0} placeholder={p.scenario_type === 'public_event' ? '50' : '0'} value={p.demand_increase_pct} onChange={(e) => setP({ ...p, demand_increase_pct: e.target.value })} /></Field>
            {p.scenario_type === 'vehicles_leave' && <Field label="Vehicles leaving"><input className="input" type="number" min={1} placeholder="8" value={p.vehicles_leaving} onChange={(e) => setP({ ...p, vehicles_leaving: e.target.value })} /></Field>}
            <Field label="Seed"><input className="input" type="number" value={p.seed} onChange={(e) => setP({ ...p, seed: Number(e.target.value) })} /></Field>
          </div>
          <button className="btn btn-primary w-full" disabled={runIt.isPending} onClick={() => runIt.mutate(false)}>{runIt.isPending ? <Spinner /> : <Play className="size-4" />} Run simulation (sandbox)</button>
          <button className="btn btn-secondary w-full" disabled={runIt.isPending} onClick={() => runIt.mutate(true)}>Run & apply to live demo data</button>
          <DataNote kind="simulated">Sandbox runs never change the database. "Apply" pushes the guided outcome into the live demo state as labelled simulation events.</DataNote>
        </div>
      </Card>
      <div className="space-y-6">
        {!result ? (
          <Card><p className="py-10 text-center text-sm muted">Choose a scenario and run it to compare outcomes <b>without</b> and <b>with</b> ParkSmart AI guidance.</p></Card>
        ) : (
          <>
            <Card title={result.scenario_name} subtitle={`${result.drivers} drivers · seed ${result.seed}${result.target_location ? ` · ${result.target_location.name}` : ''}`}
              action={<Badge className="bg-violet-50 text-violet-700 ring-violet-600/20 dark:bg-violet-500/10 dark:text-violet-300">SIMULATED</Badge>}>
              <div className="grid gap-4 md:grid-cols-2">
                {(['without_ai', 'with_ai'] as const).map((k) => {
                  const m = result[k]
                  return (
                    <div key={k} className={clsx('rounded-2xl p-4', k === 'with_ai' ? 'bg-emerald-50 dark:bg-emerald-500/10' : 'bg-slate-50 dark:bg-white/5')}>
                      <p className="text-xs font-bold tracking-wide uppercase">{k === 'with_ai' ? 'With ParkSmart AI recommendations' : 'Without ParkSmart AI'}</p>
                      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                        <div><dt className="text-xs muted">Avg search time</dt><dd className="text-xl font-bold">{m.avg_search_time_min} min</dd></div>
                        <div><dt className="text-xs muted">Parked</dt><dd className="text-xl font-bold">{m.parked}/{m.drivers}</dd></div>
                        <div><dt className="text-xs muted">Failed attempts</dt><dd className="font-semibold">{m.failed_attempts}</dd></div>
                        <div><dt className="text-xs muted">Extra distance</dt><dd className="font-semibold">{m.extra_distance_km} km</dd></div>
                        <div><dt className="text-xs muted">Fuel while searching</dt><dd className="font-semibold">{m.estimated_fuel_l} L</dd></div>
                        <div><dt className="text-xs muted">Could not park</dt><dd className="font-semibold">{m.unparked}</dd></div>
                      </dl>
                    </div>
                  )
                })}
              </div>
              <p className="mt-4 rounded-xl bg-sky-50 p-3 text-sm text-sky-900 dark:bg-sky-500/10 dark:text-sky-200">{result.expected_impact}</p>
              <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2 xl:grid-cols-4">
                <p>Free spaces now: <b>{result.initial_total_free}</b></p>
                <p>Simulated free (+60m): <b>{result.simulated_total_free_60}</b></p>
                <p>Within {result.search_radius_km} km of drivers: <b>{result.reachable_free_60}</b></p>
                <p>Estimated shortage: <b className={result.estimated_shortage ? 'text-red-600' : ''}>{result.estimated_shortage}</b></p>
              </div>
              {result.recommended_alternatives.length > 0 && <p className="mt-2 text-sm">Recommended alternatives: {result.recommended_alternatives.map((a) => `${a.name} (${a.drivers_guided} drivers)`).join(' · ')}</p>}
            </Card>
            <Card title="Impact by facility" subtitle="Occupancy after the scenario: without vs with AI guidance">
              <GroupedBars data={result.locations.map((l) => ({ name: l.name.replace(' Parking', ''), without: l.occupancy_after_without_pct, with: l.occupancy_after_with_pct }))} xKey="name" series={[{ key: 'without', name: 'Without AI' }, { key: 'with', name: 'With AI' }]} unit="%" />
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="table-head"><tr><th className="px-2 py-2">Facility</th><th className="px-2 py-2 text-right">Initial occ.</th><th className="px-2 py-2 text-right">Pred. free +60m</th><th className="px-2 py-2 text-right">Demand nearby</th><th className="px-2 py-2 text-right">Parked w/o AI</th><th className="px-2 py-2 text-right">Parked with AI</th></tr></thead>
                  <tbody>{result.locations.map((l) => <tr key={l.location_id} className="table-row"><td className="px-2 py-1.5">{l.name}{!l.open && ' (closed)'}</td><td className="px-2 py-1.5 text-right">{l.initial_occupancy_pct}%</td><td className="px-2 py-1.5 text-right">{l.predicted_free_60}</td><td className="px-2 py-1.5 text-right">{l.demand_drivers_nearby}</td><td className="px-2 py-1.5 text-right">{l.parked_without_ai}</td><td className="px-2 py-1.5 text-right">{l.parked_with_ai}</td></tr>)}</tbody>
                </table>
              </div>
            </Card>
            <Card title="Assumptions"><ul className="list-disc space-y-1 pl-5 text-sm muted">{result.assumptions.map((a) => <li key={a}>{a}</li>)}</ul><div className="mt-3"><DataNote kind="simulated">{result.disclaimer}</DataNote></div></Card>
          </>
        )}
      </div>
    </div>
  )
}
