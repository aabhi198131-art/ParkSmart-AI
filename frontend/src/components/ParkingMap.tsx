import L from 'leaflet'
import { WifiOff } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Circle, CircleMarker, MapContainer, Marker, Popup, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import type { DemandLevel } from '../types'
import { DEMO_CITY } from '../config/city'
import { DEMAND, inr } from '../utils/format'

export interface MapPoint {
  id: number
  name: string
  latitude: number
  longitude: number
  available: number
  total: number
  hourly_price: number
  demand_level: DemandLevel | string
  status?: string
  occupancy_pct?: number
  extra?: string
}

const CENTER: [number, number] = DEMO_CITY.centre

function markerIcon(p: MapPoint, selected: boolean, recommended: boolean) {
  const closed = p.status && p.status !== 'active'
  const color = closed ? '#64748b' : (DEMAND[p.demand_level as DemandLevel]?.color ?? '#257de0')
  const ring = recommended ? '0 0 0 4px rgba(16,185,129,.35),' : selected ? '0 0 0 4px rgba(14,165,233,.35),' : ''
  const html = `<div style="display:flex;flex-direction:column;align-items:center;transform:translateY(-6px)">
    <div style="display:flex;align-items:center;gap:4px;padding:4px 8px;border-radius:999px;background:#0b1630;color:#fff;font:600 12px Inter,sans-serif;white-space:nowrap;box-shadow:${ring}0 4px 12px rgba(2,6,23,.35);border:2px solid ${color}">
      ${recommended ? '<span style="color:#34d399">★</span>' : ''}<span style="width:8px;height:8px;border-radius:50%;background:${color}"></span>${closed ? 'Closed' : `${p.available} free`}
    </div>
    <div style="width:2px;height:8px;background:${color}"></div></div>`
  return L.divIcon({ html, className: 'ps-marker', iconSize: [90, 36], iconAnchor: [45, 36], popupAnchor: [0, -36] })
}

const destIcon = L.divIcon({
  html: `<div style="width:22px;height:22px;border-radius:50%;background:#0ea5e9;border:4px solid #fff;box-shadow:0 0 0 6px rgba(14,165,233,.3),0 4px 10px rgba(2,6,23,.4)"></div>`,
  className: 'ps-marker', iconSize: [22, 22], iconAnchor: [11, 11],
})

function FitBounds({ points, destination }: { points: MapPoint[]; destination?: [number, number] | null }) {
  const map = useMap()
  const key = points.map((p) => p.id).join(',') + (destination?.join(',') ?? '')
  useEffect(() => {
    const coords: [number, number][] = points.map((p) => [p.latitude, p.longitude])
    if (destination) coords.push(destination)
    if (coords.length === 1) map.setView(coords[0], 15)
    else if (coords.length > 1) map.fitBounds(L.latLngBounds(coords), { padding: [48, 48], maxZoom: 15 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return null
}

function ClickHandler({ onClick }: { onClick?: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onClick?.(e.latlng.lat, e.latlng.lng) })
  return null
}

export default function ParkingMap({
  points, destination, selectedId, recommendedId, onSelect, onMapClick, height = 420, mode = 'markers', radiusKm, destinationLabel = 'Your destination',
}: {
  points: MapPoint[]
  destination?: [number, number] | null
  destinationLabel?: string
  selectedId?: number | null
  recommendedId?: number | null
  onSelect?: (id: number) => void
  onMapClick?: (lat: number, lng: number) => void
  height?: number | string
  mode?: 'markers' | 'heat'
  radiusKm?: number
}) {
  const [tileErrors, setTileErrors] = useState(0)
  const maxCap = useMemo(() => Math.max(1, ...points.map((p) => p.total)), [points])
  return (
    <div className="relative overflow-hidden rounded-2xl ring-1 ring-slate-200 dark:ring-white/10" style={{ height }}>
      <MapContainer center={CENTER} zoom={14} scrollWheelZoom className="h-full w-full" attributionControl>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          eventHandlers={{ tileerror: () => setTileErrors((n) => n + 1), tileload: () => setTileErrors(0) }}
        />
        <FitBounds points={points} destination={destination} />
        <ClickHandler onClick={onMapClick} />
        {destination && (
          <>
            <Marker position={destination} icon={destIcon}><Tooltip direction="top" offset={[0, -10]}>{destinationLabel}</Tooltip></Marker>
            {radiusKm && <Circle center={destination} radius={radiusKm * 1000} pathOptions={{ color: '#0ea5e9', weight: 1, fillOpacity: 0.04, dashArray: '4 6' }} />}
          </>
        )}
        {mode === 'heat' &&
          points.map((p) => {
            const color = DEMAND[p.demand_level as DemandLevel]?.color ?? '#64748b'
            return (
              <CircleMarker key={`h${p.id}`} center={[p.latitude, p.longitude]} radius={18 + (p.total / maxCap) * 26}
                pathOptions={{ color, fillColor: color, fillOpacity: 0.35, weight: 2 }}
                eventHandlers={{ click: () => onSelect?.(p.id) }}>
                <Tooltip>{p.name}: {p.occupancy_pct ?? '–'}% occupied · {DEMAND[p.demand_level as DemandLevel]?.label}</Tooltip>
              </CircleMarker>
            )
          })}
        {points.map((p) => (
          <Marker key={p.id} position={[p.latitude, p.longitude]} icon={markerIcon(p, p.id === selectedId, p.id === recommendedId)}
            eventHandlers={{ click: () => onSelect?.(p.id) }} zIndexOffset={p.id === recommendedId ? 1000 : 0}>
            <Popup>
              <div className="min-w-44 space-y-1 text-slate-800">
                <p className="font-semibold">{p.name}</p>
                <p className="text-xs">{p.status && p.status !== 'active' ? <b>Currently {p.status}</b> : <><b>{p.available}</b> of {p.total} spaces free</>}</p>
                <p className="text-xs">{inr(p.hourly_price)}/hour (car) · {DEMAND[p.demand_level as DemandLevel]?.label}</p>
                {p.extra && <p className="text-xs text-slate-500">{p.extra}</p>}
                <p className="text-[10px] text-slate-400">Demo facility · database availability</p>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
      {tileErrors > 3 && (
        <div className="pointer-events-none absolute inset-x-3 top-3 z-[500] flex items-center gap-2 rounded-xl bg-white/95 px-3 py-2 text-xs text-slate-700 shadow dark:bg-navy-900/95 dark:text-slate-200">
          <WifiOff className="size-4 text-amber-500" /> Map tiles are unavailable (offline?). Parking markers and positions are still shown.
        </div>
      )}
      <div className="pointer-events-none absolute bottom-2 left-2 z-[500] flex flex-wrap gap-1.5 rounded-lg bg-white/90 px-2 py-1 text-[10px] font-medium text-slate-600 shadow-sm dark:bg-navy-900/90 dark:text-slate-300">
        {(Object.keys(DEMAND) as DemandLevel[]).map((k) => (
          <span key={k} className="flex items-center gap-1"><span className="size-2 rounded-full" style={{ background: DEMAND[k].color }} />{k}</span>
        ))}
        {recommendedId != null && <span className="flex items-center gap-1"><span className="text-emerald-500">★</span>AI pick</span>}
      </div>
    </div>
  )
}
