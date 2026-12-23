import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { AuthProvider } from '../context/AuthContext'
import { ThemeProvider } from '../context/ThemeContext'
import { getActivePortal, tokenKey } from '../context/portal'
import { api } from '../services/api'
import type { User } from '../types'

function renderAt(path: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <ThemeProvider>
        <MemoryRouter initialEntries={[path]}>
          <AuthProvider><App /></AuthProvider>
        </MemoryRouter>
      </ThemeProvider>
    </QueryClientProvider>,
  )
}

describe('routing & access control', () => {
  beforeEach(() => localStorage.clear())

  it('offers separate driver and admin portals at /login', async () => {
    renderAt('/login')
    expect(await screen.findByRole('link', { name: /driver portal/i })).toHaveAttribute('href', '/login/driver')
    expect(screen.getByRole('link', { name: /admin portal/i })).toHaveAttribute('href', '/login/admin')
  })

  it('sends anonymous users from the admin area to the admin portal with only the admin demo account', async () => {
    renderAt('/admin')
    expect(await screen.findByRole('button', { name: /log in to admin portal/i })).toBeInTheDocument()
    expect(screen.getByText('admin@parksmart.ai / Admin@123')).toBeInTheDocument()
    expect(screen.queryByText(/driver@parksmart\.ai/)).not.toBeInTheDocument()
  })

  it('sends anonymous users from the driver area to the driver portal with the driver demo accounts', async () => {
    renderAt('/app/find')
    expect(await screen.findByRole('button', { name: /log in to driver portal/i })).toBeInTheDocument()
    expect(screen.getByText('driver@parksmart.ai / Driver@123')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /log in as priya/i })).toBeInTheDocument()
    expect(screen.queryByText(/admin@parksmart\.ai/)).not.toBeInTheDocument()
  })

  it('shows a 404 page for unknown routes', async () => {
    renderAt('/does-not-exist')
    expect(await screen.findByText(/this space is empty/i)).toBeInTheDocument()
  })

  describe('separate portal sessions', () => {
    const driver = { id: 2, full_name: 'Asha Driver', email: 'driver@parksmart.ai', role: 'driver' } as User
    const admin = { id: 1, full_name: 'City Admin', email: 'admin@parksmart.ai', role: 'admin' } as User
    beforeEach(() => {
      // The fake backend answers /me from the token the API client would send for the shown portal.
      vi.spyOn(api, 'me').mockImplementation(async () => {
        const t = localStorage.getItem(tokenKey(getActivePortal()))
        if (t === 'driver-token') return driver
        if (t === 'admin-token') return admin
        throw new Error('401')
      })
    })
    afterEach(() => vi.restoreAllMocks())

    it('a driver login does not open the admin portal', async () => {
      localStorage.setItem(tokenKey('driver'), 'driver-token')
      renderAt('/admin')
      expect(await screen.findByRole('button', { name: /log in to admin portal/i })).toBeInTheDocument()
      expect(localStorage.getItem(tokenKey('driver'))).toBe('driver-token') // driver session untouched
    })

    it('an admin login does not open the driver portal', async () => {
      localStorage.setItem(tokenKey('admin'), 'admin-token')
      renderAt('/app/find')
      expect(await screen.findByRole('button', { name: /log in to driver portal/i })).toBeInTheDocument()
      expect(localStorage.getItem(tokenKey('admin'))).toBe('admin-token')
    })

    it('the driver login page sends a logged-in driver to the driver portal', async () => {
      localStorage.setItem(tokenKey('driver'), 'driver-token')
      renderAt('/login/driver')
      expect(await screen.findByRole('link', { name: /my bookings/i })).toBeInTheDocument() // driver sidebar
      expect(screen.queryByRole('link', { name: /simulation/i })).not.toBeInTheDocument() // no admin pages
    })
  })
})
