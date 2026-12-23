import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import {
  ArrowRight, BarChart3, BatteryCharging, BrainCircuit, CalendarCheck, Clock3, Fuel, Map, MapPinned, Moon, Route, ShieldCheck, Sparkles, Sun, Timer,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import Logo from '../components/Logo'
import ParkingMap from '../components/ParkingMap'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { DEMO_CITY } from '../config/city'
import { api } from '../services/api'

const FEATURES = [
  { icon: MapPinned, title: 'Live availability map', text: 'See every facility, its free spaces, price and demand level on an interactive OpenStreetMap view.' },
  { icon: BrainCircuit, title: 'AI availability prediction', text: 'A RandomForest model forecasts free spaces 15, 30 and 60 minutes ahead – with evaluated accuracy.' },
  { icon: Sparkles, title: 'Smart recommendations', text: 'An explainable score weighs availability at arrival, distance and price, and tells you why.' },
  { icon: CalendarCheck, title: 'Reserve before you go', text: 'Pick an exact slot on a visual layout. The backend prevents double bookings.' },
  { icon: Map, title: 'Demand heatmap', text: 'Low → critical demand across the city, with a suggested alternative for every hotspot.' },
  { icon: Timer, title: 'Arrival intelligence', text: 'Estimates how many spaces will be free when you actually arrive, and the risk it will be full.' },
  { icon: BarChart3, title: 'What-if simulator', text: 'Operators test events, closures and peak hours – with vs. without AI guidance.' },
  { icon: BatteryCharging, title: 'EV-ready', text: 'Filter for operational EV charging bays and EV-compatible parking.' },
]

const STEPS = [
  { icon: Route, title: 'Tell us where you are going', text: 'Pick a destination, vehicle type and arrival time.' },
  { icon: BrainCircuit, title: 'AI analyses every facility', text: 'Current database availability + ML forecasts for your arrival time.' },
  { icon: Sparkles, title: 'Get a ranked, explained pick', text: 'Availability 40% · distance 35% · price 25% – fully transparent.' },
  { icon: CalendarCheck, title: 'Book your exact slot', text: 'The slot is reserved instantly and the operator dashboard updates.' },
]

export default function Home() {
  const { user } = useAuth()
  const { theme, toggle } = useTheme()
  const nav = useNavigate()
  const summary = useQuery({ queryKey: ['summary'], queryFn: api.summary, refetchInterval: 15000 })
  const map = useQuery({ queryKey: ['map'], queryFn: api.mapLocations })
  const metrics = useQuery({ queryKey: ['model-metrics'], queryFn: api.modelMetrics })
  const mae60 = metrics.data?.metadata?.evaluation['60min'].random_forest.mae_spaces
  const appHome = user?.role === 'admin' ? '/admin' : '/app'

  return (
    <div className="min-h-screen bg-white dark:bg-navy-950">
      <header className="sticky top-0 z-40 border-b border-slate-200/60 bg-white/80 backdrop-blur-lg dark:border-white/5 dark:bg-navy-950/80">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6">
          <Link to="/"><Logo /></Link>
          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex dark:text-slate-300">
            <a href="#home" className="hover:text-slate-900 dark:hover:text-white">Home</a>
            <a href="#features" className="hover:text-slate-900 dark:hover:text-white">Features</a>
            <a href="#how" className="hover:text-slate-900 dark:hover:text-white">How It Works</a>
            <a href="#about" className="hover:text-slate-900 dark:hover:text-white">About</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <button className="btn btn-ghost btn-sm" onClick={toggle} aria-label="Toggle theme">{theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}</button>
            {/* Two separate portals, each with its own login. */}
            <Link to="/login/admin" className="btn btn-ghost btn-sm hidden sm:inline-flex">Admin portal</Link>
            {user ? (
              <Link to={appHome} className="btn btn-primary btn-sm">Open driver portal</Link>
            ) : (
              <>
                <Link to="/login/driver" className="btn btn-ghost btn-sm">Driver login</Link>
                <Link to="/register" className="btn btn-primary btn-sm">Get Started</Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* HERO */}
      <section id="home" className="relative overflow-hidden bg-gradient-to-b from-navy-950 via-navy-900 to-navy-800 text-white">
        <div className="pointer-events-none absolute inset-0 opacity-40" style={{ backgroundImage: 'radial-gradient(circle at 20% 20%, rgba(16,185,129,.25), transparent 40%), radial-gradient(circle at 80% 0%, rgba(14,165,233,.25), transparent 40%)' }} />
        <div className="relative mx-auto grid max-w-7xl gap-12 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs font-semibold text-emerald-300">
              <Sparkles className="size-3.5" /> AI-Powered Smart Parking · Smart City
            </span>
            <h1 className="mt-5 text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl">
              Find Parking Smarter.<br /><span className="bg-gradient-to-r from-emerald-300 to-cyan-300 bg-clip-text text-transparent">Reach Faster.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-slate-300">
              Discover available parking, predict future availability and reserve the best parking space with intelligent AI recommendations.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <button className="btn bg-emerald-500 px-6 py-3 text-base text-navy-950 hover:bg-emerald-400" onClick={() => nav(user ? '/app/find' : '/login/driver', { state: { from: '/app/find' } })}>
                FIND PARKING <ArrowRight className="size-4" />
              </button>
              <a href="#features" className="btn border border-white/20 px-6 py-3 text-base text-white hover:bg-white/10">EXPLORE PARKSMART AI</a>
            </div>
            <div className="mt-10 grid max-w-lg grid-cols-3 gap-4">
              <HeroStat value={summary.data ? String(summary.data.locations) : '…'} label="demo facilities" />
              <HeroStat value={summary.data ? String(summary.data.available) : '…'} label="spaces free now*" />
              <HeroStat value={mae60 != null ? `±${mae60.toFixed(1)}` : '…'} label="spaces MAE @60 min†" />
            </div>
            <p className="mt-3 text-[11px] text-slate-400">
              * From the demo database (fictional facilities, simulated events) – not verified real-time data. † Model error on held-out synthetic history.
            </p>
          </motion.div>
          <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, delay: 0.1 }}
            className="rounded-3xl border border-white/10 bg-white/5 p-3 shadow-2xl shadow-emerald-500/10">
            {map.data ? (
              <ParkingMap height={420} points={map.data.locations.map((l) => ({ ...l, demand_level: l.demand_level }))} />
            ) : (
              <div className="grid h-[420px] place-items-center rounded-2xl bg-navy-900 text-sm text-slate-400">
                {map.isError ? 'Start the backend to see the live demo map.' : 'Loading parking map…'}
              </div>
            )}
            <p className="mt-2 px-1 text-[11px] text-slate-400">Parking map preview · illustrative demo locations around central {DEMO_CITY.name}</p>
          </motion.div>
        </div>
      </section>

      {/* BENEFITS */}
      <section className="border-b border-slate-100 dark:border-white/5">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-12 sm:grid-cols-3 sm:px-6">
          {[
            { icon: Clock3, t: 'Less time searching', d: 'Know availability before you leave – and at the moment you arrive.' },
            { icon: Fuel, t: 'Less cruising, less fuel', d: 'Transparent estimator shows time, distance and fuel you could save.' },
            { icon: ShieldCheck, t: 'Guaranteed slot', d: 'Server-side validation and safe transactions prevent double booking.' },
          ].map((b) => (
            <div key={b.t} className="flex gap-4">
              <div className="rounded-xl bg-emerald-500/10 p-3 text-emerald-600 dark:text-emerald-300"><b.icon className="size-5" /></div>
              <div><h3 className="font-semibold">{b.t}</h3><p className="mt-1 text-sm muted">{b.d}</p></div>
            </div>
          ))}
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">FEATURES</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight">From data to a parked car</h2>
          <p className="mt-3 muted">Data → AI analysis → prediction → recommendation → booking → live database update.</p>
        </div>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f, i) => (
            <motion.div key={f.title} className="card p-5" initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.04 }}>
              <div className="w-fit rounded-xl bg-navy-700/5 p-2.5 text-navy-700 dark:bg-emerald-400/10 dark:text-emerald-300"><f.icon className="size-5" /></div>
              <h3 className="mt-4 font-semibold">{f.title}</h3>
              <p className="mt-1.5 text-sm muted">{f.text}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* AI SECTION */}
      <section className="bg-slate-50 dark:bg-navy-900/50">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-20 sm:px-6 lg:grid-cols-2">
          <div>
            <p className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">AI PREDICTION & RECOMMENDATION</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight">Real machine learning, honestly evaluated</h2>
            <p className="mt-4 muted">
              ParkSmart AI trains a RandomForestRegressor on weeks of (synthetic, clearly-labelled) occupancy history with a time-aware
              hold-out split. Forecasts are bounded to the facility capacity and every number shows its method and uncertainty.
            </p>
            <ul className="mt-6 space-y-3 text-sm">
              {['Forecasts for +15, +30 and +60 minutes per facility', 'Compared against persistence and seasonal baselines – no inflated claims',
                'Recommendations explain exactly why a facility ranks first', 'Automatic fallback to a labelled baseline if no model is trained'].map((t) => (
                <li key={t} className="flex gap-2"><ShieldCheck className="size-4 shrink-0 text-emerald-500" />{t}</li>
              ))}
            </ul>
          </div>
          <div className="card p-6">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Current model (from the API)</p>
            {metrics.data?.metadata ? (
              <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                {(['15min', '30min', '60min'] as const).map((h) => (
                  <div key={h} className="rounded-xl bg-slate-50 p-3 dark:bg-white/5">
                    <p className="text-xs muted">+{h.replace('min', ' min')}</p>
                    <p className="mt-1 text-xl font-bold">{metrics.data!.metadata!.evaluation[h].random_forest.mae_spaces.toFixed(2)}</p>
                    <p className="text-[11px] muted">MAE (spaces)</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-sm muted">{metrics.isLoading ? 'Loading…' : 'Model metrics appear once the backend has trained the model.'}</p>
            )}
            <p className="mt-4 text-xs muted">{metrics.data?.metadata?.algorithm ?? 'RandomForestRegressor'} · version {metrics.data?.model_version ?? '—'}</p>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how" className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="text-center"><p className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">HOW IT WORKS</p><h2 className="mt-2 text-3xl font-bold tracking-tight">Four steps to a guaranteed space</h2></div>
        <div className="mt-12 grid gap-6 md:grid-cols-4">
          {STEPS.map((s, i) => (
            <div key={s.title} className="relative card p-5">
              <span className="absolute -top-3 left-5 rounded-full bg-navy-700 px-2.5 py-0.5 text-xs font-bold text-white dark:bg-emerald-500 dark:text-navy-950">{i + 1}</span>
              <s.icon className="mt-2 size-6 text-sky-500" />
              <h3 className="mt-3 font-semibold">{s.title}</h3>
              <p className="mt-1 text-sm muted">{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ABOUT */}
      <section id="about" className="bg-navy-950 text-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-2">
          <div>
            <h2 className="text-2xl font-bold">About ParkSmart AI</h2>
            <p className="mt-3 text-slate-300">
              Drivers in crowded cities waste time and fuel circling for parking, while nearby facilities sit under-used. ParkSmart AI
              gives drivers and operators one platform for availability, forecasts, recommendations and reservations.
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-5 text-sm text-slate-300">
            <p className="font-semibold text-white">Prototype transparency</p>
            <p className="mt-2">This hackathon build is software-only (no sensors or hardware). Facilities are fictional records at illustrative {DEMO_CITY.name}
              coordinates; history is synthetic; live changes come from bookings and a labelled simulation engine. Prices are demo estimates – no payments are taken.</p>
          </div>
        </div>
        <footer className="border-t border-white/5">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-6 text-xs text-slate-400 sm:flex-row sm:px-6">
            <Logo light className="scale-90" />
            <p>Find Smart. Park Easy. · Map data © OpenStreetMap contributors</p>
          </div>
        </footer>
      </section>
    </div>
  )
}

function HeroStat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <p className="text-2xl font-bold tabular-nums">{value}</p>
      <p className="text-xs text-slate-400">{label}</p>
    </div>
  )
}
