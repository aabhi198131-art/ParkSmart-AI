/**
 * Chart components (Recharts). Validated categorical slots: series-1 blue, series-2 orange, series-3 aqua.
 * One y-axis per chart, recessive grid, 2px lines, rounded bar ends, hover tooltips on every chart.
 */
import { useMemo } from 'react'
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useTheme } from '../context/ThemeContext'
import type { DemandLevel } from '../types'
import { DEMAND } from '../utils/format'

export function useChartTheme() {
  const { theme } = useTheme()
  return useMemo(() => {
    const dark = theme === 'dark'
    return {
      dark,
      s1: dark ? '#338ced' : '#257de0',
      s2: dark ? '#e76624' : '#f47230',
      s3: dark ? '#00a888' : '#00b894',
      grid: dark ? 'rgba(255,255,255,0.06)' : '#eef2f7',
      axis: dark ? '#9c9c9c' : '#666666',
      tooltip: {
        contentStyle: {
          background: dark ? '#0d1834' : '#ffffff', border: `1px solid ${dark ? 'rgba(255,255,255,.1)' : '#e2e8f0'}`,
          borderRadius: 12, fontSize: 12, color: dark ? '#efefef' : '#191919', boxShadow: '0 8px 24px -12px rgba(2,6,23,.35)',
        },
        labelStyle: { fontWeight: 600, marginBottom: 4 },
        itemStyle: { padding: 0 },
      },
    }
  }, [theme])
}

const axisProps = (c: ReturnType<typeof useChartTheme>) => ({
  stroke: c.axis, fontSize: 11, tickLine: false, axisLine: false,
})

export function OccupancyLineChart({ data, height = 260, xKey = 'label', series }: {
  data: Record<string, unknown>[]; height?: number; xKey?: string; series: { key: string; name: string }[]
}) {
  const c = useChartTheme()
  const colors = [c.s1, c.s2, c.s3]
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey={xKey} {...axisProps(c)} minTickGap={24} />
        <YAxis {...axisProps(c)} domain={[0, 100]} unit="%" width={48} />
        <Tooltip {...c.tooltip} formatter={(v) => `${Number(v).toFixed(1)}%`} />
        {series.length > 1 && <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />}
        {series.map((s, i) => (
          <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={colors[i % 3]} strokeWidth={2} dot={false}
            activeDot={{ r: 5, strokeWidth: 2, stroke: c.dark ? '#0d1834' : '#fff' }} connectNulls />
        ))}
      </LineChart>
    </ResponsiveContainer>
  )
}

/** Recent actual occupancy + ML forecast with ±1 RMSE uncertainty band (one axis: % occupied). */
export function ForecastChart({ recent, current, horizons, capacity, height = 280 }: {
  recent: { timestamp: string; occupancy_pct: number }[]
  current: number
  horizons: { minutes: number; predicted_occupancy_pct: number; uncertainty_spaces: number }[]
  capacity: number
  height?: number
}) {
  const c = useChartTheme()
  const data = useMemo(() => {
    const now = Date.now()
    const pts: Record<string, number | null | [number, number] | string>[] = recent
      .filter((r) => now - new Date(r.timestamp).getTime() <= 3 * 3600_000)
      .map((r) => ({ t: Math.round((new Date(r.timestamp).getTime() - now) / 60000), actual: r.occupancy_pct, forecast: null }))
    pts.push({ t: 0, actual: current, forecast: current, band: [current, current] })
    for (const h of horizons) {
      const u = capacity ? (h.uncertainty_spaces / capacity) * 100 : 0
      pts.push({ t: h.minutes, actual: null, forecast: h.predicted_occupancy_pct, band: [Math.max(0, h.predicted_occupancy_pct - u), Math.min(100, h.predicted_occupancy_pct + u)] })
    }
    return pts.sort((a, b) => (a.t as number) - (b.t as number))
  }, [recent, current, horizons, capacity])
  const fmtT = (t: number) => (t === 0 ? 'Now' : t > 0 ? `+${t}m` : `${t}m`)
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey="t" type="number" domain={['dataMin', 60]} tickFormatter={fmtT} {...axisProps(c)} ticks={[-180, -120, -60, 0, 15, 30, 60]} />
        <YAxis domain={[0, 100]} unit="%" width={48} {...axisProps(c)} />
        <Tooltip {...c.tooltip} labelFormatter={(t) => fmtT(Number(t))}
          formatter={(v, name) => (Array.isArray(v) ? [`${v[0].toFixed(0)}–${v[1].toFixed(0)}%`, name] : [`${Number(v).toFixed(1)}%`, name])} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <ReferenceLine x={0} stroke={c.axis} strokeDasharray="3 3" />
        <Area dataKey="band" name="Uncertainty (±1 RMSE)" fill={c.s2} fillOpacity={0.15} stroke="none" isAnimationActive={false} />
        <Line dataKey="actual" name="Recorded occupancy" stroke={c.s1} strokeWidth={2} dot={false} connectNulls />
        <Line dataKey="forecast" name="ML forecast" stroke={c.s2} strokeWidth={2} strokeDasharray="6 4" dot={{ r: 4 }} connectNulls />
      </ComposedChart>
    </ResponsiveContainer>
  )
}

export function SimpleBarChart({ data, xKey, yKey, name, height = 260, unit, color, formatter }: {
  data: Record<string, unknown>[]; xKey: string; yKey: string; name: string; height?: number; unit?: string; color?: string
  formatter?: (v: number) => string
}) {
  const c = useChartTheme()
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }} barCategoryGap="25%">
        <CartesianGrid stroke={c.grid} vertical={false} />
        {data.length <= 10
          ? <XAxis dataKey={xKey} {...axisProps(c)} interval={0} height={36} tick={<WrappedTick fill={c.axis} />} />
          : <XAxis dataKey={xKey} {...axisProps(c)} minTickGap={16} />}
        <YAxis {...axisProps(c)} unit={unit} width={56} />
        <Tooltip {...c.tooltip} cursor={{ fill: c.grid }} formatter={(v) => [formatter ? formatter(Number(v)) : v, name]} />
        <Bar dataKey={yKey} name={name} fill={color ?? c.s1} radius={[4, 4, 0, 0]} maxBarSize={36} />
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Horizontal occupancy bars coloured by demand level (status colours, label shown alongside). */
export function LocationOccupancyBars({ data, height }: { data: { name: string; occupancy_pct: number; demand_level: string }[]; height?: number }) {
  const c = useChartTheme()
  return (
    <ResponsiveContainer width="100%" height={height ?? Math.max(180, data.length * 40)}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 24, left: 8, bottom: 0 }} barCategoryGap="28%">
        <CartesianGrid stroke={c.grid} horizontal={false} />
        <XAxis type="number" domain={[0, 100]} unit="%" {...axisProps(c)} />
        <YAxis type="category" dataKey="name" width={150} {...axisProps(c)} tick={{ fontSize: 11, fill: c.axis }} />
        <Tooltip {...c.tooltip} cursor={{ fill: c.grid }}
          formatter={(v, _n, item) => [`${Number(v).toFixed(1)}% · ${DEMAND[(item?.payload as { demand_level?: DemandLevel } | undefined)?.demand_level ?? "low"]?.label}`, 'Occupancy']} />
        <Bar dataKey="occupancy_pct" name="Occupancy" radius={[0, 4, 4, 0]} maxBarSize={22} label={{ position: 'right', fontSize: 11, fill: c.axis, formatter: (v: unknown) => `${Math.round(Number(v))}%` }}>
          {data.map((d) => <Cell key={d.name} fill={DEMAND[d.demand_level as DemandLevel]?.color ?? c.s1} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

export function GroupedBars({ data, xKey, series, height = 280, unit }: {
  data: Record<string, unknown>[]; xKey: string; series: { key: string; name: string }[]; height?: number; unit?: string
}) {
  const c = useChartTheme()
  const colors = [c.s1, c.s2, c.s3]
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }} barGap={2} barCategoryGap="22%">
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey={xKey} {...axisProps(c)} interval={0} height={36} tick={<WrappedTick fill={c.axis} />} />
        <YAxis {...axisProps(c)} unit={unit} width={52} />
        <Tooltip {...c.tooltip} cursor={{ fill: c.grid }} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.name} fill={colors[i % 3]} radius={[4, 4, 0, 0]} maxBarSize={28} />)}
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Category tick that wraps a facility name onto up to two lines instead of overlapping its neighbours. */
function WrappedTick({ x = 0, y = 0, payload, fill }: { x?: number; y?: number; payload?: { value: unknown }; fill: string }) {
  const words = String(payload?.value ?? '').split(' ')
  const lines = words.length > 1 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : words
  return (
    <text x={x} y={y + 10} textAnchor="middle" fontSize={10.5} fill={fill}>
      {lines.map((l, i) => <tspan key={i} x={x} dy={i ? 12 : 0}>{l}</tspan>)}
    </text>
  )
}
