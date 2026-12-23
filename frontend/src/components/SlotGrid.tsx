import clsx from 'clsx'
import { BatteryCharging, Bike, Car } from 'lucide-react'
import type { Slot, SlotStatus, VehicleType } from '../types'
import { SLOT } from '../utils/format'

const ICON = { car: Car, bike: Bike, ev: BatteryCharging }
const GROUP_LABEL: Record<VehicleType, string> = { car: 'Car bays', bike: 'Two-wheeler bays', ev: 'EV charging bays' }

export function SlotLegend() {
  return (
    <div className="flex flex-wrap gap-3 text-xs">
      {(Object.keys(SLOT) as SlotStatus[]).map((s) => (
        <span key={s} className="flex items-center gap-1.5 muted"><span className={clsx('size-2.5 rounded-sm', SLOT[s].dot)} />{SLOT[s].label}</span>
      ))}
    </div>
  )
}

/** Visual parking layout. Interactive slots call onSelect; colour is always backed by the slot label/status text. */
export default function SlotGrid({ slots, selectedId, onSelect, adminMode, renderAction }: {
  slots: Slot[]
  selectedId?: number | null
  onSelect?: (slot: Slot) => void
  adminMode?: boolean
  renderAction?: (slot: Slot) => React.ReactNode
}) {
  const groups = (['car', 'ev', 'bike'] as VehicleType[]).map((t) => ({ t, items: slots.filter((s) => s.vehicle_type === t) })).filter((g) => g.items.length)
  return (
    <div className="space-y-5">
      {groups.map(({ t, items }) => {
        const Icon = ICON[t]
        return (
          <div key={t}>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase"><Icon className="size-3.5" />{GROUP_LABEL[t]}</p>
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 p-3 dark:border-white/10 dark:bg-white/[0.02]">
              <div className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-2">
                {items.map((s) => {
                  const selectable = adminMode || s.bookable
                  const selected = s.id === selectedId
                  return (
                    <button
                      key={s.id}
                      type="button"
                      disabled={!selectable}
                      onClick={() => onSelect?.(s)}
                      title={s.unavailable_reason ?? `${s.slot_number} · ${SLOT[s.status].label}`}
                      aria-pressed={selected}
                      aria-label={`Slot ${s.slot_number}, ${SLOT[s.status].label}${s.bookable ? '' : ', not bookable'}`}
                      className={clsx(
                        'relative flex h-20 flex-col items-center justify-center rounded-xl border-2 text-xs font-semibold transition',
                        SLOT[s.status].cls,
                        selectable ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-md' : 'cursor-not-allowed opacity-70',
                        !adminMode && !s.bookable && s.status === 'available' && 'border-dashed opacity-60',
                        selected && 'ring-4 ring-sky-400/60 dark:ring-emerald-400/60',
                      )}
                    >
                      <Icon className="mb-1 size-4 opacity-70" />
                      {s.slot_number}
                      <span className="text-[10px] font-medium opacity-80">{s.bookable || adminMode ? SLOT[s.status].label : s.status === 'available' ? 'Booked' : SLOT[s.status].label}</span>
                      {renderAction?.(s)}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
