import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CURRENT_LOCATION_NAME, requestLocation, resetGeoState } from '../hooks/useCurrentLocation'
import { DEFAULT_DESTINATION } from '../hooks/useDestination'
import { haversineKm } from '../utils/geo'

const facilities = [{ latitude: 13.0075, longitude: 76.0978 }, { latitude: 13.004, longitude: 76.1165 }] // Hassan demo facilities

function mockGeolocation(impl: (ok: PositionCallback, fail: PositionErrorCallback) => void) {
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: impl } })
}
const position = (latitude: number, longitude: number) =>
  ({ coords: { latitude, longitude, accuracy: 25 }, timestamp: Date.now() }) as GeolocationPosition

describe('current-location search point', () => {
  beforeEach(() => resetGeoState())

  it('haversine matches a known distance (Bengaluru → Chennai ≈ 290 km)', () => {
    expect(haversineKm(12.9716, 77.5946, 13.0827, 80.2707)).toBeGreaterThan(285)
    expect(haversineKm(12.9716, 77.5946, 13.0827, 80.2707)).toBeLessThan(295)
  })

  it('uses the device position when it is inside the demo coverage area', () => {
    mockGeolocation((ok) => ok(position(13.01, 76.1))) // central Hassan
    const choose = vi.fn()
    requestLocation(facilities, choose)
    expect(choose).toHaveBeenCalledWith({ name: CURRENT_LOCATION_NAME, latitude: 13.01, longitude: 76.1 })
  })

  it('falls back to the default destination when the device is far from every demo facility', () => {
    mockGeolocation((ok) => ok(position(28.61, 77.21))) // Delhi
    const choose = vi.fn()
    requestLocation(facilities, choose)
    expect(choose).toHaveBeenCalledWith(DEFAULT_DESTINATION)
    expect(JSON.parse(sessionStorage.getItem('ps-geo-state')!).status).toBe('outside')
  })

  it('keeps the current destination when permission is denied', () => {
    mockGeolocation((_ok, fail) => fail({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3, message: '' } as GeolocationPositionError))
    const choose = vi.fn()
    requestLocation(facilities, choose)
    expect(choose).not.toHaveBeenCalled()
    expect(JSON.parse(sessionStorage.getItem('ps-geo-state')!).status).toBe('denied')
  })
})
