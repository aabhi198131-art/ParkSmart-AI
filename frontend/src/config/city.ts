import type { Destination } from '../types'

/**
 * The demo city. Keep in step with DEMO_CITY in backend/app/demo_data.py (then reset the demo data).
 * Saved destinations and search history are stored per city, so switching cities starts fresh.
 */
export const DEMO_CITY = {
  id: 'hassan',
  name: 'Hassan',
  centre: [13.0072, 76.099] as [number, number],
  /** Where searches start when the driver's own location is unavailable. */
  defaultDestination: { name: 'Mahaveera Circle', latitude: 13.0069, longitude: 76.0985 } satisfies Destination,
}
