import clsx from 'clsx'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BarChart3, BrainCircuit, CalendarCheck, CalendarClock, Car, ClipboardList, Cog, Fuel, Gauge, History, LayoutDashboard,
  LogOut, Map, MapPinned, Menu, Moon, ParkingSquare, PlayCircle, Search, Sparkles, SquareParking, Sun, TrendingUp, User, Users, X,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import Logo from '../components/Logo'
import { useAuth } from '../context/AuthContext'
import { DEMO_CITY } from '../config/city'
import { useTheme } from '../context/ThemeContext'

interface NavItem { to: string; label: string; icon: ReactNode; end?: boolean }
const ic = 'size-[18px]'

export const DRIVER_NAV: NavItem[] = [
  { to: '/app', label: 'Dashboard', icon: <LayoutDashboard className={ic} />, end: true },
  { to: '/app/find', label: 'Find Parking', icon: <Search className={ic} /> },
  { to: '/app/recommendations', label: 'AI Recommendations', icon: <Sparkles className={ic} /> },
  { to: '/app/predictions', label: 'AI Predictions', icon: <BrainCircuit className={ic} /> },
  { to: '/app/heatmap', label: 'Demand Heatmap', icon: <Map className={ic} /> },
  { to: '/app/bookings', label: 'My Bookings', icon: <CalendarCheck className={ic} /> },
  { to: '/app/history', label: 'Booking History', icon: <History className={ic} /> },
  { to: '/app/vehicles', label: 'My Vehicles', icon: <Car className={ic} /> },
  { to: '/app/savings', label: 'Search Savings', icon: <Fuel className={ic} /> },
  { to: '/app/profile', label: 'Profile & Settings', icon: <User className={ic} /> },
]

export const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Overview', icon: <Gauge className={ic} />, end: true },
  { to: '/admin/locations', label: 'Parking Locations', icon: <MapPinned className={ic} /> },
  { to: '/admin/slots', label: 'Parking Slots', icon: <SquareParking className={ic} /> },
  { to: '/admin/bookings', label: 'Bookings', icon: <CalendarClock className={ic} /> },
  { to: '/admin/users', label: 'Users', icon: <Users className={ic} /> },
  { to: '/admin/predictions', label: 'AI Predictions', icon: <BrainCircuit className={ic} /> },
  { to: '/admin/recommendations', label: 'Recommendations', icon: <Sparkles className={ic} /> },
  { to: '/admin/heatmap', label: 'Demand Heatmap', icon: <Map className={ic} /> },
  { to: '/admin/analytics', label: 'Analytics', icon: <TrendingUp className={ic} /> },
  { to: '/admin/simulation', label: 'Simulation', icon: <ParkingSquare className={ic} /> },
  { to: '/admin/reports', label: 'Reports', icon: <ClipboardList className={ic} /> },
  { to: '/admin/settings', label: 'Settings', icon: <Cog className={ic} /> },
  { to: '/admin/demo', label: 'Live Demo Guide', icon: <PlayCircle className={ic} /> },
]

function NavList({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  return (
    <nav className="space-y-0.5">
      {items.map((i) => (
        <NavLink key={i.to} to={i.to} end={i.end} onClick={onNavigate}
          className={({ isActive }) => clsx('flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition',
            isActive ? 'bg-white/10 text-white shadow-[inset_2px_0_0_#34d399]' : 'text-slate-300/80 hover:bg-white/5 hover:text-white')}>
          {i.icon}{i.label}
        </NavLink>
      ))}
    </nav>
  )
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'
  return (
    <div className="flex h-full flex-col bg-gradient-to-b from-navy-900 to-navy-950 px-3 py-5">
      <div className="px-2"><Logo light /></div>
      <p className="mt-1 px-2 text-[11px] text-slate-400">Find Smart. Park Easy.</p>
      <div className="mt-6 flex-1 space-y-6 overflow-y-auto pr-1">
        {/* Each portal shows only its own pages. */}
        <div>
          <p className="mb-2 px-3 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">{isAdmin ? 'Admin portal' : 'Driver portal'}</p>
          <NavList items={isAdmin ? ADMIN_NAV : DRIVER_NAV} onNavigate={onNavigate} />
        </div>
      </div>
      <div className="mt-4 rounded-xl border border-white/5 bg-white/[0.03] p-3 text-[11px] leading-relaxed text-slate-400">
        <BarChart3 className="mb-1 size-4 text-emerald-400" />
        Demo prototype: fictional {DEMO_CITY.name} facilities, synthetic history and simulated events.
      </div>
    </div>
  )
}

export default function AppLayout() {
  const { user, logout } = useAuth()
  const { theme, toggle } = useTheme()
  const [open, setOpen] = useState(false)
  const nav = useNavigate()
  const loc = useLocation()
  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 lg:block"><Sidebar /></aside>
      <AnimatePresence>
        {open && (
          <motion.div className="fixed inset-0 z-50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-navy-950/60" onClick={() => setOpen(false)} />
            <motion.aside className="absolute inset-y-0 left-0 w-72" initial={{ x: -300 }} animate={{ x: 0 }} exit={{ x: -300 }} transition={{ type: 'tween' }}>
              <button className="absolute top-4 right-3 z-10 rounded-lg p-1.5 text-slate-300 hover:bg-white/10" onClick={() => setOpen(false)} aria-label="Close menu"><X className="size-5" /></button>
              <Sidebar onNavigate={() => setOpen(false)} />
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200/70 bg-white/80 px-4 backdrop-blur-lg sm:px-6 dark:border-white/5 dark:bg-navy-950/80">
        <button className="btn btn-ghost btn-sm lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu className="size-5" /></button>
        {user?.role === 'driver' ? <button onClick={() => nav('/app/find')} className="hidden max-w-md flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left text-sm text-slate-400 transition hover:border-slate-300 sm:flex dark:border-white/10 dark:bg-white/5">
          <Search className="size-4" /> Where are you going? Search parking…
        </button> : <span className="hidden rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-800 sm:inline dark:bg-sky-400/10 dark:text-sky-300">Admin portal</span>}
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800 md:inline dark:bg-amber-500/10 dark:text-amber-300">DEMO DATA</span>
          <button className="btn btn-ghost btn-sm" onClick={toggle} aria-label="Toggle theme" title="Toggle light/dark theme">
            {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
          <NavLink to={user?.role === 'admin' ? '/admin/settings' : '/app/profile'} className="flex items-center gap-2 rounded-xl px-2 py-1 hover:bg-slate-100 dark:hover:bg-white/5">
            <span className="grid size-8 place-items-center rounded-full bg-gradient-to-br from-emerald-400 to-sky-500 text-xs font-bold text-white">
              {user?.full_name.split(' ').map((p) => p[0]).slice(0, 2).join('')}
            </span>
            <span className="hidden text-left leading-tight sm:block">
              <span className="block text-sm font-semibold">{user?.full_name}</span>
              <span className="block text-[11px] capitalize muted">{user?.role}</span>
            </span>
          </NavLink>
          <button className="btn btn-ghost btn-sm" onClick={() => { const r = user?.role; logout(); nav(r === 'admin' ? '/login/admin' : '/login/driver') }} aria-label="Log out" title="Log out">
            <LogOut className="size-4" />
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <motion.div key={loc.pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
          <Outlet />
        </motion.div>
      </main>
    </div>
  )
}

