import { UserPlus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Field, Spinner } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { errorMessage } from '../services/api'
import { AuthShell } from './Login'

export default function Register() {
  const { user, register } = useAuth()
  const nav = useNavigate()
  const [form, setForm] = useState({ full_name: '', email: '', phone: '', password: '', confirm: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (user) return <Navigate to="/app" replace />

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value })
  const pwWeak = form.password.length > 0 && (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password))
  const mismatch = form.confirm.length > 0 && form.confirm !== form.password

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (pwWeak || mismatch) return
    setBusy(true)
    setError(null)
    try {
      await register({ full_name: form.full_name, email: form.email, phone: form.phone || undefined, password: form.password })
      toast.success('Account created – welcome to ParkSmart AI!')
      nav('/app/vehicles', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell title="Create your driver account" subtitle="Reserve parking in seconds with AI recommendations.">
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Full name"><input className="input" required minLength={2} value={form.full_name} onChange={set('full_name')} autoComplete="name" /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email"><input className="input" type="email" required value={form.email} onChange={set('email')} autoComplete="email" /></Field>
          <Field label="Phone (optional)"><input className="input" value={form.phone} onChange={set('phone')} placeholder="+91 98xxx xxxxx" autoComplete="tel" /></Field>
        </div>
        <Field label="Password" hint="At least 8 characters with a letter and a number" error={pwWeak ? 'At least 8 characters, including a letter and a number' : undefined}>
          <input className="input" type="password" required value={form.password} onChange={set('password')} autoComplete="new-password" />
        </Field>
        <Field label="Confirm password" error={mismatch ? 'Passwords do not match' : undefined}>
          <input className="input" type="password" required value={form.confirm} onChange={set('confirm')} autoComplete="new-password" />
        </Field>
        {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
        <button className="btn btn-primary w-full py-3" disabled={busy || pwWeak || mismatch || !form.full_name || !form.email || !form.password}>
          {busy ? <Spinner /> : <UserPlus className="size-4" />} Create account
        </button>
      </form>
      <p className="mt-6 text-center text-sm muted">Already registered? <Link className="font-semibold text-sky-600 hover:underline dark:text-emerald-400" to="/login/driver">Log in</Link></p>
    </AuthShell>
  )
}
