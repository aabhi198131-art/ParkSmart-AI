import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Search, Users } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Badge, ConfirmDialog, ErrorState, PageHeader, Skeleton } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { api, errorMessage } from '../services/api'
import type { User } from '../types'
import { fmtDate } from '../utils/format'

export default function ManageUsers() {
  const qc = useQueryClient()
  const { user: me } = useAuth()
  const [q, setQ] = useState('')
  const [role, setRole] = useState('')
  const [target, setTarget] = useState<{ user: User; body: { is_active?: boolean; role?: string }; label: string } | null>(null)
  const res = useQuery({ queryKey: ['users', q, role], queryFn: () => api.users({ q: q || undefined, role: role || undefined, page_size: 100 }) })
  const update = useMutation({
    mutationFn: () => api.updateUser(target!.user.id, target!.body),
    onSuccess: () => { toast.success('User updated'); setTarget(null); qc.invalidateQueries({ queryKey: ['users'] }) },
    onError: (e) => { toast.error(errorMessage(e)); setTarget(null) },
  })
  return (
    <div className="space-y-5">
      <PageHeader title="Users" icon={<Users className="size-5" />} subtitle="Drivers and administrators. Deactivated users cannot log in." />
      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-60 flex-1"><Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" /><input className="input pl-9" placeholder="Search name or email…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="input w-40" value={role} onChange={(e) => setRole(e.target.value)} aria-label="Role"><option value="">All roles</option><option value="driver">Drivers</option><option value="admin">Admins</option></select>
      </div>
      {res.isError ? <ErrorState message={errorMessage(res.error)} /> : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="table-head"><tr><th className="px-4 py-3">User</th><th className="px-3 py-3">Phone</th><th className="px-3 py-3">Role</th><th className="px-3 py-3 text-right">Bookings</th><th className="px-3 py-3 text-right">Vehicles</th><th className="px-3 py-3">Joined</th><th className="px-3 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
            <tbody>
              {res.isLoading && <tr><td colSpan={8} className="p-4"><Skeleton className="h-32" /></td></tr>}
              {res.data?.items.map((u) => (
                <tr key={u.id} className="table-row">
                  <td className="px-4 py-3"><p className="font-medium">{u.full_name}</p><p className="text-xs muted">{u.email}</p></td>
                  <td className="px-3 py-3">{u.phone ?? '—'}</td>
                  <td className="px-3 py-3"><Badge className={u.role === 'admin' ? 'bg-navy-50 text-navy-700 ring-navy-600/20 dark:bg-navy-400/15 dark:text-navy-200' : undefined}>{u.role}</Badge></td>
                  <td className="px-3 py-3 text-right tabular-nums">{u.booking_count}</td><td className="px-3 py-3 text-right tabular-nums">{u.vehicle_count}</td>
                  <td className="px-3 py-3">{fmtDate(u.created_at)}</td>
                  <td className="px-3 py-3">{u.is_active ? <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300">active</Badge> : <Badge className="bg-slate-200 text-slate-600">inactive</Badge>}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {u.id !== me?.id && (
                      <>
                        <button className="btn btn-ghost btn-sm" onClick={() => setTarget({ user: u, body: { is_active: !u.is_active }, label: u.is_active ? 'Deactivate' : 'Activate' })}>{u.is_active ? 'Deactivate' : 'Activate'}</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => setTarget({ user: u, body: { role: u.role === 'admin' ? 'driver' : 'admin' }, label: u.role === 'admin' ? 'Make driver' : 'Make admin' })}>{u.role === 'admin' ? 'Make driver' : 'Make admin'}</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ConfirmDialog open={!!target} onClose={() => setTarget(null)} onConfirm={() => update.mutate()} loading={update.isPending}
        title={`${target?.label}: ${target?.user.full_name}?`} confirmLabel={target?.label} message="Users with active bookings cannot be deactivated." />
    </div>
  )
}
