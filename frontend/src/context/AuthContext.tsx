import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { api } from '../services/api'
import type { User } from '../types'
import { portalForPath, setActivePortal, tokenKey, type Portal } from './portal'

interface AuthState {
  /** The session of the portal being shown (driver portal or admin portal); never the other one's. */
  user: User | null
  portal: Portal
  loading: boolean
  /** With `role`, an account of another role is refused and its session is never stored. */
  login: (email: string, password: string, role?: User['role']) => Promise<User>
  register: (data: { full_name: string; email: string; phone?: string; password: string }) => Promise<User>
  /** Logs out of the current portal only. */
  logout: () => void
  refresh: () => Promise<void>
}

// eslint-disable-next-line react-refresh/only-export-components
export class WrongPortalError extends Error {
  actualRole: User['role']
  constructor(actualRole: User['role']) {
    super(actualRole === 'admin'
      ? 'This is an admin account. Please sign in through the Admin portal.'
      : 'This is a driver account. Please sign in through the Driver portal.')
    this.actualRole = actualRole
  }
}

const AuthContext = createContext<AuthState | null>(null)

type Sessions = Record<Portal, User | null | undefined> // undefined = not loaded yet

export function AuthProvider({ children }: { children: ReactNode }) {
  const portal = portalForPath(useLocation().pathname)
  // Set during render so that requests made by this render's children already carry the right token.
  setActivePortal(portal)
  const [sessions, setSessions] = useState<Sessions>({ driver: undefined, admin: undefined })
  const qc = useQueryClient()
  const setSession = useCallback((p: Portal, u: User | null) => setSessions((s) => ({ ...s, [p]: u })), [])

  const load = useCallback(async (p: Portal) => {
    if (!localStorage.getItem(tokenKey(p))) return setSession(p, null)
    try {
      setSession(p, await api.me())
    } catch {
      localStorage.removeItem(tokenKey(p))
      setSession(p, null)
    }
  }, [setSession])

  // Load the shown portal's session the first time that portal is opened.
  useEffect(() => {
    if (sessions[portal] === undefined) load(portal)
  }, [portal, sessions, load])

  // Cached data belongs to the portal that fetched it.
  const lastPortal = useRef(portal)
  useEffect(() => {
    if (lastPortal.current !== portal) {
      lastPortal.current = portal
      qc.clear()
    }
  }, [portal, qc])

  useEffect(() => {
    const onUnauthorized = (e: Event) => setSession((e as CustomEvent<Portal>).detail ?? portal, null)
    window.addEventListener('ps-unauthorized', onUnauthorized)
    return () => window.removeEventListener('ps-unauthorized', onUnauthorized)
  }, [portal, setSession])

  const value = useMemo<AuthState>(() => {
    const store = (p: Portal, token: string, u: User) => {
      localStorage.setItem(tokenKey(p), token)
      qc.clear()
      setSession(p, u)
      return u
    }
    return {
      user: sessions[portal] ?? null,
      portal,
      loading: sessions[portal] === undefined,
      refresh: () => load(portal),
      login: async (email, password, role) => {
        const r = await api.login(email, password)
        if (role && r.user.role !== role) throw new WrongPortalError(r.user.role)
        return store(r.user.role, r.access_token, r.user)
      },
      register: async (data) => {
        const r = await api.register(data)
        return store('driver', r.access_token, r.user)
      },
      logout: () => {
        localStorage.removeItem(tokenKey(portal))
        qc.clear()
        setSession(portal, null)
      },
    }
  }, [sessions, portal, load, qc, setSession])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
