import clsx from 'clsx'
import { ArrowLeft, ArrowRight, Car, Copy, LogIn, ShieldCheck, UserRound } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import Logo from '../components/Logo'
import { Field, Spinner } from '../components/ui'
import { useAuth, WrongPortalError } from '../context/AuthContext'
import { errorMessage } from '../services/api'
import type { Portal } from '../context/portal'

export type { Portal }


/** Seeded demo accounts (created by the backend seed script; see README). */
const DEMO_ACCOUNTS: Record<Portal, { name: string; email: string; password: string }[]> = {
  driver: [
    { name: 'Demo Driver', email: 'driver@parksmart.ai', password: 'Driver@123' },
    { name: 'Rahul', email: 'rahul@parksmart.ai', password: 'Driver@123' },
    { name: 'Priya', email: 'priya@parksmart.ai', password: 'Driver@123' },
  ],
  admin: [{ name: 'City Administrator', email: 'admin@parksmart.ai', password: 'Admin@123' }],
}

const PORTAL = {
  driver: {
    title: 'Driver portal',
    icon: Car,
    home: '/app',
    headline: <>Find Smart.<br />Park Easy.</>,
    pitch: 'Parking near your current location, AI forecasts of free spaces when you arrive, and a reserved slot before you leave.',
    blurb: 'Find parking near you, check forecasts and reserve a slot.',
  },
  admin: {
    title: 'Admin portal',
    icon: ShieldCheck,
    home: '/admin',
    headline: <>City parking<br />command center.</>,
    pitch: 'Monitor occupancy across facilities, manage slots and bookings, run what-if simulations and retrain the forecast model.',
    blurb: 'Manage facilities, monitor occupancy, run simulations.',
  },
} as const

export function AuthShell({ children, title, subtitle, portal = 'driver' }: { children: ReactNode; title: string; subtitle: string; portal?: Portal | null }) {
  const p = PORTAL[portal ?? 'driver']
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className={clsx('relative hidden overflow-hidden p-12 text-white lg:flex lg:flex-col',
        portal === 'admin' ? 'bg-gradient-to-br from-slate-950 via-navy-950 to-sky-950' : 'bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800')}>
        <div className="pointer-events-none absolute inset-0 opacity-40"
          style={{ backgroundImage: portal === 'admin' ? 'radial-gradient(circle at 70% 25%, rgba(14,165,233,.35), transparent 45%)' : 'radial-gradient(circle at 30% 30%, rgba(16,185,129,.3), transparent 45%)' }} />
        <Link to="/" className="relative"><Logo light /></Link>
        <div className="relative mt-auto">
          {portal && (
            <span className={clsx('mb-4 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold',
              portal === 'admin' ? 'bg-sky-400/15 text-sky-200' : 'bg-emerald-400/15 text-emerald-200')}>
              <p.icon className="size-3.5" /> {p.title}
            </span>
          )}
          <h2 className="text-4xl font-extrabold tracking-tight">{p.headline}</h2>
          <p className="mt-4 max-w-md text-slate-300">{p.pitch}</p>
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-md animate-fade-in">
          <Link to="/" className="mb-8 inline-block lg:hidden"><Logo /></Link>
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="mt-1 text-sm muted">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </div>
  )
}

/** /login: choose the Driver or the Admin portal. */
export default function Login() {
  const state = useLocation().state as { from?: string } | null

  return (
    <AuthShell portal={null} title="Choose your portal" subtitle="Drivers and administrators sign in separately. Each portal has its own login and opens only its own pages.">
      <div className="space-y-3">
        {(['driver', 'admin'] as const).map((k) => {
          const p = PORTAL[k]
          const demo = DEMO_ACCOUNTS[k][0]
          return (
            <Link key={k} to={`/login/${k}`} state={state} className="card group flex items-center gap-4 p-5 transition hover:-translate-y-0.5 hover:shadow-lg">
              <span className={clsx('grid size-12 shrink-0 place-items-center rounded-2xl',
                k === 'admin' ? 'bg-sky-100 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300')}>
                <p.icon className="size-6" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{p.title}</span>
                <span className="block text-sm muted">{p.blurb}</span>
                <span className="mt-1 block truncate font-mono text-[11px] muted">Demo: {demo.email} / {demo.password}</span>
              </span>
              <ArrowRight className="size-5 shrink-0 text-slate-400 transition group-hover:translate-x-0.5" />
            </Link>
          )
        })}
      </div>
      <p className="mt-6 text-center text-sm muted">New driver? <Link className="font-semibold text-sky-600 hover:underline dark:text-emerald-400" to="/register">Create an account</Link></p>
    </AuthShell>
  )
}

/** /login/driver and /login/admin: a sign-in page per role. An account of the other role is refused. */
export function PortalLogin({ portal }: { portal: Portal }) {
  const { user, login } = useAuth()
  const nav = useNavigate()
  const from = (useLocation().state as { from?: string } | null)?.from
  const p = PORTAL[portal]
  const accounts = DEMO_ACCOUNTS[portal]
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ text: string; other?: Portal } | null>(null)

  const target = from && from.startsWith(p.home) ? from : p.home
  // This portal's own session only: being logged in to the other portal does not open this one.
  if (user && user.role === portal) return <Navigate to={target} replace />

  async function doLogin(e: string, pw: string) {
    setBusy(true)
    setError(null)
    try {
      const u = await login(e, pw, portal)
      toast.success(`Welcome back, ${u.full_name.split(' ')[0]}!`)
      nav(target, { replace: true })
    } catch (err) {
      setError(err instanceof WrongPortalError ? { text: err.message, other: err.actualRole } : { text: errorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    doLogin(email, password)
  }

  return (
    <AuthShell portal={portal} title={`${p.title} login`}
      subtitle={portal === 'admin' ? 'For parking administrators. Driver accounts cannot sign in here.' : 'Find, predict and reserve parking near you.'}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Email"><input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={accounts[0].email} /></Field>
        <Field label="Password"><input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" /></Field>
        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">
            {error.text}{' '}
            {error.other && <Link className="font-semibold underline" to={`/login/${error.other}`}>Go to the {PORTAL[error.other].title}</Link>}
          </p>
        )}
        <button className={clsx('btn w-full py-3', portal === 'admin' ? 'bg-sky-600 text-white hover:bg-sky-500' : 'btn-primary')} disabled={busy || !email || !password}>
          {busy ? <Spinner /> : <LogIn className="size-4" />} Log in to {p.title}
        </button>
      </form>

      <div className="mt-6 rounded-2xl border border-dashed border-slate-300 p-4 dark:border-white/10">
        <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Demo {portal} account{accounts.length > 1 ? 's' : ''}</p>
        <ul className="mt-3 space-y-2">
          {accounts.map((a) => (
            <li key={a.email} className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 dark:bg-white/5">
              <UserRound className="size-4 shrink-0 text-slate-400" />
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-medium">{a.name}</span>
                <span className="block truncate font-mono text-[11px] muted">{a.email} / {a.password}</span>
              </span>
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} title="Fill the form with this account"
                onClick={() => { setEmail(a.email); setPassword(a.password); setError(null) }}><Copy className="size-3.5" /> Fill</button>
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => doLogin(a.email, a.password)}
                aria-label={`Log in as ${a.name}`}>Log in</button>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] muted">Demo accounts on a demo database. Do not reuse these passwords anywhere.</p>
      </div>

      <div className="mt-6 flex items-center justify-between text-sm">
        <Link to="/login" className="inline-flex items-center gap-1 muted hover:underline"><ArrowLeft className="size-3.5" /> All portals</Link>
        {portal === 'driver'
          ? <Link className="font-semibold text-sky-600 hover:underline dark:text-emerald-400" to="/register">Create a driver account</Link>
          : <Link className="font-semibold text-sky-600 hover:underline" to="/login/driver">Driver portal →</Link>}
      </div>
    </AuthShell>
  )
}
