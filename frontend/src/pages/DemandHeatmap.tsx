import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Flame } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import ParkingMap from '../components/ParkingMap'
import { useAuth } from '../context/AuthContext'
import { PORTAL_HOME } from '../context/portal'
import { Card, DataNote, DemandBadge, ErrorState, PageHeader, Skeleton } from '../components/ui'
import { api, errorMessage } from '../services/api'
import type { DemandLevel } from '../types'
import { DEMAND } from '../utils/format'

export default function DemandHeatmap() {
  const { portal } = useAuth()
  const res = useQuery({ queryKey: ['heatmap'], queryFn: api.heatmap, refetchInterval: 10000 })
  const [sel, setSel] = useState<number | null>(null)
  if (res.isError) return <ErrorState message={errorMessage(res.error)} onRetry={res.refetch} />
  const locs = res.data?.locations ?? []
  const th = res.data?.thresholds
  return (
    <div className="space-y-6">
      <PageHeader title="Smart Parking Heatmap" icon={<Flame className="size-5" />} subtitle="Demand across the demo city area, from current database occupancy and the ML forecast." />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div>
          {res.isLoading ? <Skeleton className="h-[560px]" /> : (
            <ParkingMap mode="heat" height={560} selectedId={sel} onSelect={setSel}
              points={locs.map((l) => ({ id: l.location_id, name: l.name, latitude: l.latitude, longitude: l.longitude, available: l.available, total: l.capacity, hourly_price: 0, demand_level: l.demand_level, status: l.status, occupancy_pct: l.occupancy_pct, extra: `Predicted in 60 min: ${l.predicted_occupancy_pct_60}% (${l.predicted_demand_level})` }))} />
          )}
          {th && (
            <div className="mt-3 flex flex-wrap gap-4 text-xs">
              {(Object.keys(DEMAND) as DemandLevel[]).map((k, i) => {
                const ranges = [`< ${th.moderate}%`, `${th.moderate}–${th.high}%`, `${th.high}–${th.critical}%`, `≥ ${th.critical}%`]
                return <span key={k} className="flex items-center gap-1.5"><span className="size-3 rounded-full" style={{ background: DEMAND[k].color }} />{DEMAND[k].label} ({ranges[i]})</span>
              })}
            </div>
          )}
          <div className="mt-2"><DataNote>{res.data?.note}</DataNote></div>
        </div>
        <Card title="Locations by demand" padded={false}>
          <ul className="max-h-[600px] divide-y divide-slate-100 overflow-y-auto dark:divide-white/5">
            {[...locs].sort((a, b) => b.occupancy_pct - a.occupancy_pct).map((l) => (
              <li key={l.location_id} className={sel === l.location_id ? 'bg-sky-50/60 dark:bg-emerald-400/5' : ''}>
                <button className="w-full px-5 py-4 text-left" onClick={() => setSel(l.location_id)}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">{l.name}</p>
                    <span className="text-lg font-bold tabular-nums">{l.occupancy_pct}%</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5"><DemandBadge level={l.demand_level} /><DemandBadge level={l.predicted_demand_level} prefix="+60m: " /></div>
                  <p className="mt-1.5 text-xs muted">{l.status !== 'active' ? `Facility ${l.status}` : `${l.available} free now · ~${l.predicted_available_60} predicted in 60 min · trend ${l.trend}`}</p>
                  {l.recommended_alternative && (
                    <Link to={`${PORTAL_HOME[portal]}/parking/${l.recommended_alternative.location_id}`} className="mt-2 flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      Try {l.recommended_alternative.name} instead ({l.recommended_alternative.distance_km} km, {l.recommended_alternative.available} free) <ArrowRight className="size-3" />
                    </Link>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  )
}
