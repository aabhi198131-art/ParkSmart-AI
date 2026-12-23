export type Role = 'driver' | 'admin'
export type VehicleType = 'car' | 'bike' | 'ev'
export type SlotStatus = 'available' | 'occupied' | 'reserved' | 'disabled'
export type DemandLevel = 'low' | 'moderate' | 'high' | 'critical'
export type BookingStatus = 'pending' | 'confirmed' | 'cancelled' | 'completed' | 'expired'

export interface User {
  id: number
  full_name: string
  email: string
  phone: string | null
  role: Role
  is_active: boolean
  created_at: string
  booking_count?: number
  vehicle_count?: number
}

export interface Vehicle {
  id: number
  vehicle_type: VehicleType
  vehicle_number: string
  nickname: string | null
  created_at: string
}

export interface TypeCounts { total: number; available: number; occupied: number; reserved: number; disabled: number }

export interface Availability extends TypeCounts {
  occupancy_pct: number
  by_type: Partial<Record<VehicleType, TypeCounts>>
  demand_level: DemandLevel
}

export interface ParkingLocation {
  id: number
  name: string
  address: string
  city: string
  latitude: number
  longitude: number
  total_capacity: number
  hourly_price: number
  bike_hourly_price: number
  opening_time: string
  closing_time: string
  vehicle_types: VehicleType[]
  ev_charging: boolean
  ev_charger_status: 'operational' | 'maintenance' | 'none'
  ev_slots: number
  status: 'active' | 'closed' | 'maintenance'
  category: string
  is_demo: boolean
  is_open_now: boolean
  availability: Availability
  distance_km: number | null
  recommendation_score: number | null
  predicted_available_60: number | null
  created_at: string
}

export interface Page<T> { items: T[]; total: number; page: number; page_size: number; data_note?: string }

export interface Slot {
  id: number
  location_id: number
  location_name: string
  slot_number: string
  vehicle_type: VehicleType
  status: SlotStatus
  bookable: boolean
  unavailable_reason: string | null
  booking: { booking_reference: string; start_time: string; end_time: string; booking_date: string; driver_name: string | null } | null
}

export interface Booking {
  id: number
  booking_reference: string
  user_id: number
  driver_name: string
  driver_email: string
  location_id: number
  location_name: string
  location_address: string
  latitude: number
  longitude: number
  slot_id: number
  slot_number: string
  vehicle_type: VehicleType
  vehicle_number: string | null
  booking_date: string
  start_time: string
  end_time: string
  duration: number
  hourly_price: number
  total_price: number
  status: BookingStatus
  source: string
  created_at: string
  cancelled_at: string | null
  price_note: string
}

export interface Horizon {
  minutes: number
  predicted_occupied: number
  predicted_available: number
  predicted_occupancy_pct: number
  uncertainty_spaces: number
}

export interface Forecast {
  location_id: number
  location_name: string
  generated_at: string
  method: string
  model_version: string
  current: { capacity: number; occupied: number; available: number; occupancy_pct: number }
  horizons: Horizon[]
  trend: 'increasing' | 'decreasing' | 'stable'
  explanation: string
  data_quality: Record<string, boolean | string>
  historical_pattern: { minutes: number; occupancy_pct: number }[]
  recent: { timestamp: string; occupancy_pct: number; source: string }[]
  is_estimate: boolean
  disclaimer: string
  status?: string
}

export interface ArrivalRisk {
  travel_minutes: number
  expected_free_at_arrival: number
  probability_full: number
  risk_level: 'low' | 'medium' | 'high'
}

export interface Recommendation {
  location_id: number
  name: string
  address: string
  latitude: number
  longitude: number
  distance_km: number
  walking_minutes: number
  estimated_travel_minutes: number
  hourly_price: number
  estimated_cost: number
  available_now: number
  type_capacity: number
  predicted_free_at_arrival: number
  predicted_available: Record<string, number>
  occupancy_pct: number
  demand_level: DemandLevel
  ev_charging: boolean
  arrival: ArrivalRisk
  prediction_method: string
  scores: { availability: number; distance: number; price: number }
  weights: { availability: number; distance: number; price: number }
  contributions: { availability: number; distance: number; price: number }
  score: number
  rank: number
  explanation: string
}

export interface RecommendationResponse {
  generated_at: string
  destination: { latitude: number; longitude: number }
  vehicle_type: VehicleType
  weights: { availability: number; distance: number; price: number }
  max_distance_km: number
  results: Recommendation[]
  excluded: { location_id: number; name: string; reason: string; distance_km: number }[]
  methodology: string
}

export interface HeatmapLocation {
  location_id: number
  name: string
  latitude: number
  longitude: number
  status: string
  capacity: number
  available: number
  occupancy_pct: number
  demand_level: DemandLevel
  predicted_occupancy_pct_60: number
  predicted_available_60: number
  predicted_demand_level: DemandLevel
  trend: string
  prediction_method: string
  recommended_alternative: { location_id: number; name: string; distance_km: number; available: number; demand_level: DemandLevel } | null
}

export interface Destination { name: string; latitude: number; longitude: number }

export interface SimEvent {
  id?: number
  timestamp: string
  event_type: string
  location_id: number
  location_name: string | null
  slot_number: string | null
  details: string | null
  source: string
}

export interface SimulationState {
  status: 'stopped' | 'running' | 'paused'
  speed: number
  scenario: string
  seed: number
  target_location_id: number | null
  tick_count: number
  events_generated: number
  tick_interval_seconds: number
  started_at: string | null
  last_error: string | null
  note: string
  recent_events: SimEvent[]
}
