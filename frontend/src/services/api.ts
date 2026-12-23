import axios, { AxiosError } from 'axios'
import { getActivePortal, tokenKey } from '../context/portal'
import type {
  Booking,
  Destination,
  Forecast,
  HeatmapLocation,
  Page,
  ParkingLocation,
  RecommendationResponse,
  SimulationState,
  Slot,
  User,
  Vehicle,
} from '../types'


export const http = axios.create({ baseURL: import.meta.env.VITE_API_URL ?? '', timeout: 30000 })

http.interceptors.request.use((config) => {
  const token = localStorage.getItem(tokenKey(getActivePortal()))
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

http.interceptors.response.use(
  (r) => r,
  (error: AxiosError) => {
    const portal = getActivePortal()
    if (error.response?.status === 401 && localStorage.getItem(tokenKey(portal)) && !error.config?.url?.includes('/auth/login')) {
      localStorage.removeItem(tokenKey(portal))
      window.dispatchEvent(new CustomEvent('ps-unauthorized', { detail: portal }))
    }
    return Promise.reject(error)
  },
)

/** Human-readable message from any API error. */
/** A place returned by the backend's Geoapify proxy. */
export interface GeoPlace { name: string; address: string; formatted: string; latitude: number; longitude: number; city?: string | null; country_code?: string | null }

export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (axios.isAxiosError(err)) {
    if (!err.response) return 'Cannot reach the ParkSmart AI server. Is the backend running on port 8000?'
    const detail = (err.response.data as { detail?: unknown })?.detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) return detail.map((d) => d.msg ?? String(d)).join('; ')
  }
  return err instanceof Error ? err.message : fallback
}

const get = <T>(url: string, params?: object) => http.get<T>(url, { params }).then((r) => r.data)
const post = <T>(url: string, body?: unknown, params?: object) => http.post<T>(url, body, { params }).then((r) => r.data)
const put = <T>(url: string, body?: unknown) => http.put<T>(url, body).then((r) => r.data)
const patch = <T>(url: string, body?: unknown) => http.patch<T>(url, body).then((r) => r.data)
const del = (url: string, params?: object) => http.delete(url, { params }).then((r) => r.data)

export interface LocationQuery {
  q?: string
  lat?: number
  lng?: number
  vehicle_type?: string
  ev?: boolean
  max_price?: number
  max_distance?: number
  sort?: string
  status?: string
  open_now?: boolean
  available_only?: boolean
  with_predictions?: boolean
  page_size?: number
}

export const api = {
  // auth
  login: (email: string, password: string) => post<{ access_token: string; user: User }>('/api/auth/login', { email, password }),
  register: (body: { full_name: string; email: string; phone?: string; password: string }) =>
    post<{ access_token: string; user: User }>('/api/auth/register', body),
  me: () => get<User>('/api/auth/me'),
  updateMe: (body: { full_name?: string; phone?: string }) => put<User>('/api/auth/me', body),
  changePassword: (body: { current_password: string; new_password: string }) => post('/api/auth/change-password', body),
  vehicles: () => get<Vehicle[]>('/api/users/me/vehicles'),
  addVehicle: (body: { vehicle_type: string; vehicle_number: string; nickname?: string }) => post<Vehicle>('/api/users/me/vehicles', body),
  deleteVehicle: (id: number) => del(`/api/users/me/vehicles/${id}`),

  // parking
  locations: (q: LocationQuery = {}) => get<Page<ParkingLocation>>('/api/parking/locations', q),
  location: (id: number) => get<ParkingLocation & { forecast: Pick<Forecast, 'horizons' | 'trend' | 'explanation' | 'method' | 'model_version' | 'disclaimer'> }>(`/api/parking/locations/${id}`),
  createLocation: (body: unknown) => post<ParkingLocation>('/api/parking/locations', body),
  updateLocation: (id: number, body: unknown) => put<ParkingLocation>(`/api/parking/locations/${id}`, body),
  deleteLocation: (id: number, force = false) => del(`/api/parking/locations/${id}`, { force }),
  slots: (id: number, params: { booking_date?: string; start_time?: string; end_time?: string; vehicle_type?: string } = {}) =>
    get<Slot[]>(`/api/parking/locations/${id}/slots`, params),
  createSlots: (id: number, body: { vehicle_type: string; count: number }) => post<Slot[]>(`/api/parking/locations/${id}/slots`, body),
  updateSlot: (id: number, body: { status?: string; vehicle_type?: string }) => put<Slot>(`/api/parking/slots/${id}`, body),
  deleteSlot: (id: number) => del(`/api/parking/slots/${id}`),
  slotHistory: (id: number) => get<{ slot_number: string; location_name: string; events: { id: number; event_type: string; timestamp: string; source: string; details: string | null }[] }>(`/api/parking/slots/${id}/history`),
  mapLocations: () => get<{ locations: (Pick<ParkingLocation, 'id' | 'name' | 'address' | 'latitude' | 'longitude' | 'status' | 'hourly_price' | 'bike_hourly_price' | 'ev_charging' | 'is_demo'> & { total: number; available: number; occupied: number; reserved: number; occupancy_pct: number; demand_level: string })[]; note: string }>('/api/map/locations'),
  destinations: () => get<{ destinations: Destination[]; note: string }>('/api/map/destinations'),
  geoStatus: () => get<{ enabled: boolean; provider: string }>('/api/geo/status'),
  geoAutocomplete: (text: string, lat?: number, lng?: number) => get<{ results: GeoPlace[]; attribution: string }>('/api/geo/autocomplete', { text, lat, lng }),
  geoReverse: (lat: number, lng: number) => get<{ place: GeoPlace; attribution: string }>('/api/geo/reverse', { lat, lng }),

  // bookings
  createBooking: (body: { slot_id: number; booking_date: string; start_time: string; end_time: string; vehicle_id?: number | null }) =>
    post<Booking>('/api/bookings', body),
  myBookings: (params: { q?: string; status?: string; page?: number; page_size?: number } = {}) => get<Page<Booking>>('/api/bookings/my', params),
  allBookings: (params: object = {}) => get<Page<Booking>>('/api/bookings', params),
  booking: (id: number) => get<Booking>(`/api/bookings/${id}`),
  cancelBooking: (id: number) => patch<Booking>(`/api/bookings/${id}/cancel`),

  // AI
  predict: (id: number) => get<Forecast>(`/api/ai/predict/${id}`),
  predictions: () => get<{ items: Forecast[]; model_version: string; method: string }>('/api/ai/predictions'),
  recommend: (params: object) => get<RecommendationResponse>('/api/ai/recommend', params),
  arrival: (params: object) => get<ArrivalResponse>('/api/ai/arrival', params),
  demand: (days = 28) => get<DemandAnalytics>('/api/ai/demand-analytics', { days }),
  heatmap: () => get<{ locations: HeatmapLocation[]; thresholds: Record<string, number>; note: string; generated_at: string }>('/api/ai/heatmap'),
  modelMetrics: () => get<ModelMetrics>('/api/ai/model-metrics'),
  retrain: () => post<{ message: string }>('/api/ai/train'),
  savings: (body: object) => post<SavingsResult>('/api/ai/savings', body),
  savingsDefaults: () => get<Record<string, number>>('/api/ai/savings/defaults'),
  mySavings: () => get<{ trips: number; total: SavingsResult['per_trip']; per_trip: SavingsResult['per_trip']; disclaimer: string }>('/api/ai/savings/me'),

  // dashboards & admin
  summary: () => get<CitySummary>('/api/dashboard/summary'),
  driverDashboard: () => get<{ active_bookings: Booking[]; recent_bookings: Booking[]; total_bookings: number; estimated_spend: number }>('/api/dashboard/driver'),
  overview: () => get<AdminOverview>('/api/admin/overview'),
  occupancy: (hours = 24) => get<{ series: { timestamp: string; occupancy_pct: number }[]; by_location: { location_id: number; name: string; points: { timestamp: string; occupancy_pct: number }[] }[] }>('/api/admin/occupancy', { hours }),
  revenue: (days = 30) => get<{ daily: { date: string; revenue: number; bookings: number; cancelled: number }[]; by_location: { name: string; revenue: number }[]; total: number; note: string }>('/api/admin/revenue', { days }),
  reports: (period: string, days = 90) => get<{ items: ReportRow[]; totals: { bookings: number; revenue: number; cancelled: number } }>('/api/admin/reports', { period, days }),
  exportBookings: (params: object = {}) => http.get('/api/admin/reports/bookings.csv', { params, responseType: 'blob' }),
  users: (params: object = {}) => get<Page<User>>('/api/users', params),
  updateUser: (id: number, body: { is_active?: boolean; role?: string }) => patch<User>(`/api/users/${id}`, body),
  settings: () => get<Record<string, unknown>>('/api/admin/settings'),
  updateSettings: (values: Record<string, unknown>) => put<Record<string, unknown>>('/api/admin/settings', { values }),

  // simulation
  simStatus: () => get<SimulationState>('/api/simulation/status'),
  simStart: (body: object) => post<SimulationState>('/api/simulation/start', body),
  simPause: () => post<SimulationState>('/api/simulation/pause'),
  simResume: () => post<SimulationState>('/api/simulation/resume'),
  simSpeed: (value: number) => post<SimulationState>('/api/simulation/speed', undefined, { value }),
  simStep: (ticks = 1) => post<SimulationState & { events: unknown[] }>('/api/simulation/step', undefined, { ticks }),
  simReset: () => post<{ message: string }>('/api/simulation/reset'),
  simEvent: (body: object) => post<{ count: number }>('/api/simulation/event', body),
  scenarios: () => get<{ available: { type: string; name: string; description: string }[]; history: { id: number; scenario_name: string; created_at: string; summary: string }[] }>('/api/simulation/scenarios'),
  runScenario: (body: object) => post<ScenarioResult>('/api/simulation/scenario', body),
}

export interface ArrivalResponse {
  location_id: number
  location_name: string
  available_now: number
  travel_minutes: number
  expected_free_at_arrival: number
  probability_full: number
  risk_level: 'low' | 'medium' | 'high'
  predicted_arrival_time: string
  alternative: { location_id: number; name: string; distance_km: number; hourly_price: number; predicted_free_at_arrival: number; score: number } | null
  explanation: string
  disclaimer: string
}

export interface CitySummary {
  locations: number
  total: number
  available: number
  occupied: number
  reserved: number
  disabled: number
  occupancy_pct: number
  demand_distribution: Record<string, number>
  data_note: string
}

export interface AdminOverview {
  metrics: Record<string, number>
  locations: {
    location_id: number
    name: string
    status: string
    total: number
    available: number
    occupied: number
    reserved: number
    disabled: number
    occupancy_pct: number
    demand_level: string
    predicted_available_60: number
    trend: string
  }[]
  data_note: string
}

export interface DemandAnalytics {
  window_days: number
  thresholds: Record<string, number>
  data_sources: Record<string, number>
  hourly_profile: { hour: number; label: string; weekday: number | null; weekend: number | null }[]
  peak_hours: { weekday: { hour: string; occupancy_pct: number }[]; weekend: { hour: string; occupancy_pct: number }[] }
  weekday_vs_weekend: { weekday_avg_pct: number | null; weekend_avg_pct: number | null }
  daily_trend: { date: string; occupancy_pct: number }[]
  locations: { location_id: number; name: string; avg_occupancy_pct: number; peak_hour: string; peak_occupancy_pct: number; weekday_avg_pct: number; weekend_avg_pct: number; utilization_class: string }[]
  high_demand_locations: string[]
  low_demand_locations: string[]
  current: HeatmapLocation[]
  current_distribution: Record<string, number>
}

export interface MetricSet { mae_spaces: number; rmse_spaces: number; r2: number; mae_pct_points: number; rmse_pct_points: number }

export interface ModelMetrics {
  ready: boolean
  model_version: string
  method: string
  load_error: string | null
  metadata: {
    model_version: string
    algorithm: string
    trained_at: string
    training_seconds: number
    hyperparameters: Record<string, number>
    features: string[]
    target: string
    split: { method: string; cutoff: string; train_rows: number; test_rows: number; final_fit_rows: number }
    data: { history_rows: number; locations: number; first_timestamp: string; last_timestamp: string; note: string }
    evaluation: Record<string, { random_forest: MetricSet; baseline_persistence: MetricSet; baseline_seasonal: MetricSet }>
    feature_importances: { feature: string; importance: number }[]
  } | null
  training: { status: string; started_at: string | null; finished_at: string | null; error: string | null }
  baseline_description: string
}

export interface SavingsResult {
  per_trip: { time_saved_min: number; distance_avoided_km: number; fuel_saved_l: number; money_saved: number; co2_avoided_kg: number }
  monthly: SavingsResult['per_trip']
  yearly: SavingsResult['per_trip']
  formulas: string[]
  disclaimer: string
}

export interface ReportRow { period: string; total: number; confirmed: number; completed: number; cancelled: number; expired: number; pending: number; revenue: number; hours: number }

export interface ModeMetrics { drivers: number; parked: number; unparked: number; failed_attempts: number; avg_search_time_min: number; total_search_time_h: number; extra_distance_km: number; estimated_fuel_l: number; success_rate_pct: number }

export interface ScenarioResult {
  scenario_type: string
  scenario_name: string
  description: string
  seed: number
  drivers: number
  target_location: { id: number; name: string } | null
  assumptions: string[]
  initial_total_free: number
  simulated_total_free_60: number
  reachable_free_60: number
  search_radius_km: number
  estimated_shortage: number
  without_ai: ModeMetrics
  with_ai: ModeMetrics
  locations: { location_id: number; name: string; open: boolean; initial_occupancy_pct: number; initial_free: number; predicted_free_60: number; simulated_free_60: number; demand_drivers_nearby: number; parked_without_ai: number; parked_with_ai: number; occupancy_after_without_pct: number; occupancy_after_with_pct: number }[]
  recommended_alternatives: { location_id: number; name: string; drivers_guided: number }[]
  expected_impact: string
  disclaimer: string
  applied_events?: number
}
