import clsx from 'clsx'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, FlaskConical, Inbox, Info, Loader2, RefreshCw, X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import type { DemandLevel } from '../types'
import { DEMAND } from '../utils/format'

export function PageHeader({ title, subtitle, actions, icon }: { title: string; subtitle?: ReactNode; actions?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex items-start gap-3">
        {icon && <div className="mt-0.5 rounded-xl bg-navy-700/5 p-2.5 text-navy-700 dark:bg-emerald-400/10 dark:text-emerald-300">{icon}</div>}
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{title}</h1>
          {subtitle && <p className="mt-1 text-sm muted">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Card({ className, children, title, subtitle, action, padded = true }: {
  className?: string; children: ReactNode; title?: ReactNode; subtitle?: ReactNode; action?: ReactNode; padded?: boolean
}) {
  return (
    <section className={clsx('card', className)}>
      {(title || action) && (
        <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-white/5">
          <div>
            {title && <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs muted">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={clsx(padded && 'p-5')}>{children}</div>
    </section>
  )
}

export function StatCard({ label, value, icon, hint, tone = 'navy' }: {
  label: string; value: ReactNode; icon?: ReactNode; hint?: ReactNode; tone?: 'navy' | 'emerald' | 'red' | 'blue' | 'amber' | 'cyan' | 'slate'
}) {
  const tones = {
    navy: 'bg-navy-700/5 text-navy-700 dark:bg-navy-400/15 dark:text-navy-200',
    emerald: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300',
    red: 'bg-red-500/10 text-red-600 dark:text-red-300',
    blue: 'bg-blue-500/10 text-blue-600 dark:text-blue-300',
    amber: 'bg-amber-500/10 text-amber-600 dark:text-amber-300',
    cyan: 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-300',
    slate: 'bg-slate-500/10 text-slate-600 dark:text-slate-300',
  }
  return (
    <div className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">{label}</p>
        {icon && <div className={clsx('rounded-lg p-2', tones[tone])}>{icon}</div>}
      </div>
      <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">{value}</p>
      {hint && <p className="mt-1 text-xs muted">{hint}</p>}
    </div>
  )
}

export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={clsx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', className ?? 'bg-slate-100 text-slate-700 ring-slate-500/20 dark:bg-white/5 dark:text-slate-300')}>
      {children}
    </span>
  )
}

export function DemandBadge({ level, prefix }: { level: DemandLevel | string; prefix?: string }) {
  const d = DEMAND[level as DemandLevel] ?? DEMAND.low
  return (
    <Badge className={d.badge}>
      <span className="size-1.5 rounded-full" style={{ background: d.color }} aria-hidden />
      {prefix}{d.label}
    </Badge>
  )
}

export function DataNote({ children, kind = 'demo' }: { children: ReactNode; kind?: 'demo' | 'estimate' | 'simulated' }) {
  const Icon = kind === 'demo' ? Info : FlaskConical
  return (
    <p className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
      <Icon className="mt-0.5 size-3.5 shrink-0" />
      <span>{children}</span>
    </p>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('animate-pulse rounded-lg bg-slate-200/70 dark:bg-white/5', className)} />
}

export function SkeletonCards({ n = 4, className = 'h-28' }: { n?: number; className?: string }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => <Skeleton key={i} className={className} />)}
    </>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx('size-4 animate-spin', className)} />
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 rounded-2xl bg-slate-100 p-3 text-slate-400 dark:bg-white/5">{icon ?? <Inbox className="size-6" />}</div>
      <h3 className="font-semibold text-slate-800 dark:text-slate-200">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-6 py-8 text-center dark:border-red-500/20 dark:bg-red-500/5">
      <AlertTriangle className="size-6 text-red-500" />
      <p className="text-sm text-red-700 dark:text-red-300">{message}</p>
      {onRetry && (
        <button className="btn btn-secondary btn-sm" onClick={onRetry}>
          <RefreshCw className="size-3.5" /> Retry
        </button>
      )}
    </div>
  )
}

export function Modal({ open, onClose, title, children, footer, wide }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[1000] flex items-center justify-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-navy-950/50 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            role="dialog" aria-modal="true" aria-label={title}
            className={clsx('card relative max-h-[90vh] w-full overflow-y-auto', wide ? 'max-w-3xl' : 'max-w-lg')}
            initial={{ y: 16, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 16, scale: 0.98 }}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-white/5">
              <h2 className="font-semibold">{title}</h2>
              <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close"><X className="size-4" /></button>
            </div>
            <div className="p-5">{children}</div>
            {footer && <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4 dark:border-white/5">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function ConfirmDialog({ open, onClose, onConfirm, title, message, confirmLabel = 'Confirm', danger, loading }: {
  open: boolean; onClose: () => void; onConfirm: () => void; title: string; message: ReactNode; confirmLabel?: string; danger?: boolean; loading?: boolean
}) {
  return (
    <Modal open={open} onClose={onClose} title={title}
      footer={<>
        <button className="btn btn-secondary" onClick={onClose} disabled={loading}>Cancel</button>
        <button className={clsx('btn', danger ? 'btn-danger' : 'btn-primary')} onClick={onConfirm} disabled={loading}>
          {loading && <Spinner />} {confirmLabel}
        </button>
      </>}
    >
      <div className="text-sm text-slate-600 dark:text-slate-300">{message}</div>
    </Modal>
  )
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: ReactNode }[] }) {
  return (
    <div role="tablist" className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-white/5">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={value === t.value} onClick={() => onChange(t.value)}
          className={clsx('rounded-lg px-3 py-1.5 text-sm font-medium transition',
            value === t.value ? 'bg-white text-slate-900 shadow-sm dark:bg-navy-800 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200')}>
          {t.label}
        </button>
      ))}
    </div>
  )
}

export function Field({ label, children, hint, error }: { label: string; children: ReactNode; hint?: ReactNode; error?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-red-600">{error}</span> : hint ? <span className="mt-1 block text-xs muted">{hint}</span> : null}
    </label>
  )
}

export function Meter({ value, color }: { value: number; color?: string }) {
  const v = Math.max(0, Math.min(100, value))
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/5" role="meter" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${v}%`, background: color ?? '#257de0' }} />
    </div>
  )
}
