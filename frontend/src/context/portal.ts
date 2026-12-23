/**
 * The app has two separate portals with separate sessions: the admin portal (/admin/*, /login/admin)
 * and the driver portal (everything else). Each keeps its own token, so logging in to one never opens
 * or replaces the other, and both can be open side by side in different tabs.
 */
export type Portal = 'driver' | 'admin'

export const PORTAL_HOME: Record<Portal, string> = { driver: '/app', admin: '/admin' }

export function portalForPath(pathname: string): Portal {
  return pathname === '/admin' || pathname.startsWith('/admin/') || pathname.startsWith('/login/admin') ? 'admin' : 'driver'
}

export const tokenKey = (portal: Portal) => `ps-token-${portal}`

// The portal of the page currently shown; the API client sends that portal's token.
let active: Portal = typeof window !== 'undefined' ? portalForPath(window.location.pathname) : 'driver'
export const getActivePortal = () => active
export const setActivePortal = (p: Portal) => { active = p }

// Sessions from before the portals were split are dropped once.
if (typeof localStorage !== 'undefined') localStorage.removeItem('ps-token')
