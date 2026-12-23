import clsx from 'clsx'
import { BatteryCharging, Bike, Car, Clock, MapPin, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { ParkingLocation } from '../types'
import { DEMAND, hhmm, inr, km } from '../utils/format'
import { Badge, DemandBadge, Meter } from './ui'

export default function ParkingCard({ loc, selected, onSelect, vehicleType, bookSuffix = '' }: {
  loc: ParkingLocation; selected?: boolean; onSelect?: () => void; vehicleType?: string; bookSuffix?: string
}) {
  const a = loc.availability
  const typeAvail = vehicleType ? a.by_type[vehicleType as 'car']?.available ?? 0 : a.available
  const closed = loc.status !== 'active'
  return (
    <article
      onClick={onSelect}
      className={clsx('card cursor-pointer p-4 transition hover:-translate-y-0.5 hover:shadow-lg',
        selected && 'ring-2 ring-sky-500 dark:ring-emerald-400')}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="truncate font-semibold text-slate-900 dark:text-white">{loc.name}</h3>
            {loc.recommendation_score != null && (
              <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300">
                <Sparkles className="size-3" /> {loc.recommendation_score.toFixed(0)}
              </Badge>
            )}
          </div>
          <p className="mt-0.5 flex items-center gap-1 truncate text-xs muted"><MapPin className="size-3 shrink-0" />{loc.address}</p>
        </div>
        <div className="text-right">
          <p className="text-lg font-bold text-slate-900 dark:text-white">{inr(vehicleType === 'bike' ? loc.bike_hourly_price : loc.hourly_price)}</p>
          <p className="text-[11px] muted">per hour</p>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-slate-50 py-2 dark:bg-white/5">
          <p className={clsx('text-lg font-bold tabular-nums', closed ? 'text-slate-400' : typeAvail === 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400')}>
            {closed ? '—' : typeAvail}
          </p>
          <p className="text-[11px] muted">{vehicleType ? `${vehicleType} free` : 'free'} / {a.total}</p>
        </div>
        <div className="rounded-xl bg-slate-50 py-2 dark:bg-white/5">
          <p className="text-lg font-bold tabular-nums">{loc.predicted_available_60 ?? '—'}</p>
          <p className="text-[11px] muted">est. free in 60m</p>
        </div>
        <div className="rounded-xl bg-slate-50 py-2 dark:bg-white/5">
          <p className="text-lg font-bold tabular-nums">{km(loc.distance_km)}</p>
          <p className="text-[11px] muted">distance</p>
        </div>
      </div>

      <div className="mt-3">
        <div className="mb-1 flex justify-between text-[11px] muted"><span>{a.occupancy_pct}% occupied</span><span>{a.reserved} reserved</span></div>
        <Meter value={a.occupancy_pct} color={DEMAND[a.demand_level].color} />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {closed ? <Badge className="bg-slate-200 text-slate-700 ring-slate-500/20">Currently {loc.status}</Badge> : <DemandBadge level={a.demand_level} />}
        <Badge><Clock className="size-3" />{hhmm(loc.opening_time)}–{hhmm(loc.closing_time)}</Badge>
        {loc.vehicle_types.includes('car') && <Badge><Car className="size-3" />Car</Badge>}
        {loc.vehicle_types.includes('bike') && <Badge><Bike className="size-3" />Bike</Badge>}
        {loc.ev_charging && (
          <Badge className="bg-cyan-50 text-cyan-700 ring-cyan-600/20 dark:bg-cyan-500/10 dark:text-cyan-300">
            <BatteryCharging className="size-3" />EV {loc.ev_slots}{loc.ev_charger_status !== 'operational' && ' (maint.)'}
          </Badge>
        )}
      </div>

      <div className="mt-4 flex gap-2" onClick={(e) => e.stopPropagation()}>
        <Link to={`/app/parking/${loc.id}`} className="btn btn-secondary btn-sm flex-1">View details</Link>
        <Link to={`/app/parking/${loc.id}/book${bookSuffix}`} className={clsx('btn btn-primary btn-sm flex-1', closed && 'pointer-events-none opacity-50')} aria-disabled={closed}>
          Book now
        </Link>
      </div>
    </article>
  )
}
