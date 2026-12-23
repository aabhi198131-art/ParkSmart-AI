import { useMutation } from '@tanstack/react-query'
import { KeyRound, Moon, Save, Sun, UserRound } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Card, Field, PageHeader, Spinner, Tabs } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { api, errorMessage } from '../services/api'
import { fmtDate } from '../utils/format'

export default function Profile() {
  const { user, refresh } = useAuth()
  const { theme, setTheme } = useTheme()
  const [profile, setProfile] = useState({ full_name: user?.full_name ?? '', phone: user?.phone ?? '' })
  const [pw, setPw] = useState({ current_password: '', new_password: '', confirm: '' })
  const save = useMutation({
    mutationFn: () => api.updateMe(profile),
    onSuccess: async () => { await refresh(); toast.success('Profile updated') },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const change = useMutation({
    mutationFn: () => api.changePassword({ current_password: pw.current_password, new_password: pw.new_password }),
    onSuccess: () => { toast.success('Password changed'); setPw({ current_password: '', new_password: '', confirm: '' }) },
    onError: (e) => toast.error(errorMessage(e)),
  })
  return (
    <div className="space-y-6">
      <PageHeader title="Profile & Settings" icon={<UserRound className="size-5" />} subtitle={`${user?.email} · ${user?.role} · member since ${user ? fmtDate(user.created_at) : ''}`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Personal details">
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
            <Field label="Full name"><input className="input" value={profile.full_name} minLength={2} required onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} /></Field>
            <Field label="Email"><input className="input" value={user?.email ?? ''} disabled /></Field>
            <Field label="Phone"><input className="input" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></Field>
            <button className="btn btn-primary" disabled={save.isPending}>{save.isPending ? <Spinner /> : <Save className="size-4" />} Save changes</button>
          </form>
        </Card>
        <div className="space-y-6">
          <Card title="Appearance">
            <Tabs value={theme} onChange={setTheme} tabs={[{ value: 'light', label: <span className="flex items-center gap-1.5"><Sun className="size-4" />Light</span> }, { value: 'dark', label: <span className="flex items-center gap-1.5"><Moon className="size-4" />Dark</span> }]} />
          </Card>
          <Card title="Change password">
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (pw.new_password !== pw.confirm) { toast.error('Passwords do not match'); return } change.mutate() }}>
              <Field label="Current password"><input className="input" type="password" required value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} /></Field>
              <Field label="New password" hint="8+ characters with a letter and a number"><input className="input" type="password" minLength={8} required value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} /></Field>
              <Field label="Confirm new password"><input className="input" type="password" required value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></Field>
              <button className="btn btn-secondary" disabled={change.isPending}>{change.isPending ? <Spinner /> : <KeyRound className="size-4" />} Update password</button>
            </form>
          </Card>
        </div>
      </div>
    </div>
  )
}
