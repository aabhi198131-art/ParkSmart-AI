import type { BookingStatus, DemandLevel, SlotStatus, VehicleType } from '../types'

export const inr = (v: number, digits = 0) =>
  '₹' + v.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })

export const hhmm = (t: string) => t?.slice(0, 5)

export const fmtDate = (d: string) =>
  new Date(d.length <= 10 ? d + 'T00:00:00' : d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

export const fmtDateTime = (d: string) =>
  new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export const fmtTime = (d: string) => new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })

export const km = (v: number | null | undefined) =>
  v == null ? '—' : v < 1 ? `${Math.round(v * 1000)} m` : `${v.toFixed(1)} km`

/** Local date as YYYY-MM-DD (not UTC). */
export const isoDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const toHHMM = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

export function hoursBetween(start: string, end: string) {
  const [sh, sm] = start.split(':').map(Number)
  const [eh, em] = end.split(':').map(Number)
  return (eh * 60 + em - (sh * 60 + sm)) / 60
}

/** Status palette (validated) – always rendered with a text label, never colour alone. */
export const DEMAND: Record<DemandLevel, { label: string; color: string; badge: string }> = {
  low: { label: 'Low demand', color: '#0aac23', badge: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300' },
  moderate: { label: 'Moderate demand', color: '#fbb315', badge: 'bg-amber-50 text-amber-800 ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-300' },
  high: { label: 'High demand', color: '#f18a59', badge: 'bg-orange-50 text-orange-800 ring-orange-600/20 dark:bg-orange-500/10 dark:text-orange-300' },
  critical: { label: 'Critical demand', color: '#dc3c3d', badge: 'bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-500/10 dark:text-red-300' },
}

export const SLOT: Record<SlotStatus, { label: string; cls: string; dot: string }> = {
  available: { label: 'Available', cls: 'border-emerald-500/60 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200', dot: 'bg-emerald-500' },
  occupied: { label: 'Occupied', cls: 'border-red-500/50 bg-red-50 text-red-800 dark:bg-red-500/10 dark:text-red-200', dot: 'bg-red-500' },
  reserved: { label: 'Reserved', cls: 'border-blue-500/50 bg-blue-50 text-blue-800 dark:bg-blue-500/10 dark:text-blue-200', dot: 'bg-blue-500' },
  disabled: { label: 'Disabled', cls: 'border-slate-300 bg-slate-100 text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-500', dot: 'bg-slate-400' },
}

export const BOOKING_STATUS: Record<BookingStatus, string> = {
  pending: 'bg-amber-50 text-amber-800 ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-300',
  confirmed: 'bg-blue-50 text-blue-700 ring-blue-600/20 dark:bg-blue-500/10 dark:text-blue-300',
  completed: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300',
  cancelled: 'bg-slate-100 text-slate-600 ring-slate-500/20 dark:bg-white/5 dark:text-slate-400',
  expired: 'bg-slate-100 text-slate-500 ring-slate-500/20 dark:bg-white/5 dark:text-slate-500',
}

export const VEHICLE_LABEL: Record<VehicleType, string> = { car: 'Car', bike: 'Bike', ev: 'EV' }

export const directionsUrl = (lat: number, lng: number) =>
  `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=%3B${lat}%2C${lng}#map=16/${lat}/${lng}`
