import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { BrainCircuit, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ForecastChart, SimpleBarChart } from '../components/charts'
import { Badge, Card, DataNote, ErrorState, PageHeader, Skeleton } from '../components/ui'
import { api, errorMessage, type MetricSet } from '../services/api'
import { fmtDateTime } from '../utils/format'
import { TREND_ICON } from './ParkingDetails'

export default function AIPredictions({ admin }: { admin?: boolean }) {
  const qc = useQueryClient()
  const list = useQuery({ queryKey: ['predictions'], queryFn: api.predictions, refetchInterval: 30000 })
  const metrics = useQuery({ queryKey: ['model-metrics'], queryFn: api.modelMetrics, refetchInterval: (q) => (q.state.data?.training.status === 'training' ? 3000 : false) })
  const [sel, setSel] = useState<number | null>(null)
  useEffect(() => { if (sel == null && list.data?.items.length) setSel(list.data.items[0].location_id) }, [list.data, sel])
  const detail = useQuery({ queryKey: ['predict', sel], queryFn: () => api.predict(sel!), enabled: sel != null, refetchInterval: 30000 })
  const retrain = useMutation({
    mutationFn: api.retrain,
    onSuccess: (r) => { toast.success(r.message); qc.invalidateQueries({ queryKey: ['model-metrics'] }) },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const training = metrics.data?.training.status === 'training'
  useEffect(() => { if (metrics.data?.training.status === 'completed') qc.invalidateQueries({ queryKey: ['predictions'] }) }, [metrics.data?.training.status, qc])
  const meta = metrics.data?.metadata

  return (
    <div className="space-y-6">
      <PageHeader title="AI Availability Predictions" icon={<BrainCircuit className="size-5" />}
        subtitle="Expected free spaces in 15, 30 and 60 minutes for every facility (RandomForestRegressor)."
        actions={admin && <button className="btn btn-primary" onClick={() => retrain.mutate()} disabled={training || retrain.isPending}><RefreshCw className={clsx('size-4', training && 'animate-spin')} />{training ? 'Training…' : 'Retrain model'}</button>} />

      {list.isError ? <ErrorState message={errorMessage(list.error)} onRetry={list.refetch} /> : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="table-head"><tr>
              <th className="px-4 py-3">Facility</th><th className="px-3 py-3 text-right">Capacity</th><th className="px-3 py-3 text-right">Free now</th><th className="px-3 py-3 text-right">Occupancy</th>
              <th className="px-3 py-3 text-right">+15 min</th><th className="px-3 py-3 text-right">+30 min</th><th className="px-3 py-3 text-right">+60 min</th><th className="px-4 py-3">Trend</th>
            </tr></thead>
            <tbody>
              {list.isLoading && <tr><td colSpan={8} className="p-4"><Skeleton className="h-40" /></td></tr>}
              {list.data?.items.map((f) => {
                const T = TREND_ICON[f.trend]
                return (
                  <tr key={f.location_id} onClick={() => setSel(f.location_id)} className={clsx('table-row cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5', sel === f.location_id && 'bg-sky-50/70 dark:bg-emerald-400/5')}>
                    <td className="px-4 py-3 font-medium">{f.location_name}{f.status !== 'active' && <Badge className="ml-2 bg-slate-200 text-slate-700">{f.status}</Badge>}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{f.current.capacity}</td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums">{f.current.available}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{f.current.occupancy_pct}%</td>
                    {f.horizons.map((h) => <td key={h.minutes} className="px-3 py-3 text-right tabular-nums">{h.predicted_available} <span className="text-[10px] muted">±{h.uncertainty_spaces}</span></td>)}
                    <td className="px-4 py-3"><span className={clsx('flex items-center gap-1 capitalize', f.trend === 'increasing' ? 'text-orange-600 dark:text-orange-300' : f.trend === 'decreasing' ? 'text-emerald-600 dark:text-emerald-300' : 'muted')}><T className="size-4" />{f.trend} demand</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {detail.data && (
        <Card title={`Forecast · ${detail.data.location_name}`} subtitle={`Generated ${fmtDateTime(detail.data.generated_at)} · method: ${detail.data.method} · ${detail.data.model_version}`}>
          <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
            <ForecastChart recent={detail.data.recent} current={detail.data.current.occupancy_pct} horizons={detail.data.horizons} capacity={detail.data.current.capacity} />
            <div className="space-y-3 text-sm">
              <p className="rounded-xl bg-sky-50 p-3 text-sky-900 dark:bg-sky-500/10 dark:text-sky-200">{detail.data.explanation}</p>
              <div>
                <p className="label">Inputs used</p>
                <ul className="space-y-1 text-xs muted">
                  <li>Recent trend data: {detail.data.data_quality.recent_trend ? 'available' : 'missing → assumed flat'}</li>
                  <li>Recent arrivals/departures: {detail.data.data_quality.recent_flows ? 'available' : 'missing → historical average'}</li>
                  <li>Historical pattern: {String(detail.data.data_quality.historical_pattern)}</li>
                  <li>Historical occupancy now → +60m: {detail.data.historical_pattern[0].occupancy_pct}% → {detail.data.historical_pattern[3].occupancy_pct}%</li>
                </ul>
              </div>
              <DataNote kind="estimate">{detail.data.disclaimer}</DataNote>
            </div>
          </div>
        </Card>
      )}

      <Card title="Prediction methodology & model evaluation" subtitle="Metrics computed on a time-aware held-out test period – never fabricated">
        {metrics.isLoading ? <Skeleton className="h-40" /> : !meta ? (
          <p className="text-sm muted">{metrics.data?.load_error ?? 'No trained model'} – forecasts currently use the clearly-labelled baseline ({metrics.data?.baseline_description}).</p>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-3 text-sm">
              <p><b>{meta.algorithm}</b></p>
              <p className="muted">Target: {meta.target}.</p>
              <p className="muted">Split: {meta.split.method}; cutoff {fmtDateTime(meta.split.cutoff)} · {meta.split.train_rows.toLocaleString()} train / {meta.split.test_rows.toLocaleString()} test rows. Trained {fmtDateTime(meta.trained_at)} in {meta.training_seconds}s.</p>
              <p className="muted">Data: {meta.data.history_rows.toLocaleString()} history rows, {meta.data.locations} facilities. {meta.data.note}</p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="table-head"><tr><th className="px-2 py-2">Horizon</th><th className="px-2 py-2">Method</th><th className="px-2 py-2 text-right">MAE (spaces)</th><th className="px-2 py-2 text-right">RMSE</th><th className="px-2 py-2 text-right">R²</th></tr></thead>
                  <tbody>
                    {Object.entries(meta.evaluation).flatMap(([h, ev]) => ([['RandomForest', ev.random_forest], ['Seasonal baseline', ev.baseline_seasonal], ['Persistence baseline', ev.baseline_persistence]] as [string, MetricSet][]).map(([name, m], i) => (
                      <tr key={h + name} className={clsx('table-row', i === 0 && 'font-semibold')}>
                        <td className="px-2 py-1.5">{i === 0 ? h.replace('min', ' min') : ''}</td><td className="px-2 py-1.5">{name}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{m.mae_spaces.toFixed(2)}</td><td className="px-2 py-1.5 text-right tabular-nums">{m.rmse_spaces.toFixed(2)}</td><td className="px-2 py-1.5 text-right tabular-nums">{m.r2.toFixed(3)}</td>
                      </tr>
                    )))}
                  </tbody>
                </table>
              </div>
              <DataNote>Honest reading: on this synthetic data the RandomForest clearly beats naive persistence and roughly matches the strong seasonal baseline, because the synthetic history is itself built from seasonal demand curves.</DataNote>
            </div>
            <div>
              <p className="label">Top feature importances</p>
              <SimpleBarChart data={meta.feature_importances.slice(0, 8).map((f) => ({ ...f, pct: +(f.importance * 100).toFixed(1) }))} xKey="feature" yKey="pct" name="Importance" unit="%" height={300} formatter={(v) => `${v}%`} />
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}
