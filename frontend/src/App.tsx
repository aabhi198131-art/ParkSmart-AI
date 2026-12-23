import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Spinner } from './components/ui'
import { useAuth } from './context/AuthContext'
import AppLayout from './layouts/AppLayout'
import Home from './pages/Home'
import Login, { PortalLogin } from './pages/Login'
import Register from './pages/Register'

const DriverDashboard = lazy(() => import('./pages/DriverDashboard'))
const FindParking = lazy(() => import('./pages/FindParking'))
const ParkingDetails = lazy(() => import('./pages/ParkingDetails'))
const SlotSelection = lazy(() => import('./pages/SlotSelection'))
const BookingConfirmation = lazy(() => import('./pages/BookingConfirmation'))
const BookingHistory = lazy(() => import('./pages/BookingHistory'))
const AIRecommendations = lazy(() => import('./pages/AIRecommendations'))
const AIPredictions = lazy(() => import('./pages/AIPredictions'))
const DemandHeatmap = lazy(() => import('./pages/DemandHeatmap'))
const Vehicles = lazy(() => import('./pages/Vehicles'))
const Profile = lazy(() => import('./pages/Profile'))
const Savings = lazy(() => import('./pages/Savings'))
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'))
const ManageLocations = lazy(() => import('./pages/ManageLocations'))
const ManageSlots = lazy(() => import('./pages/ManageSlots'))
const ManageBookings = lazy(() => import('./pages/ManageBookings'))
const ManageUsers = lazy(() => import('./pages/ManageUsers'))
const Analytics = lazy(() => import('./pages/Analytics'))
const Simulation = lazy(() => import('./pages/Simulation'))
const Reports = lazy(() => import('./pages/Reports'))
const AdminSettings = lazy(() => import('./pages/AdminSettings'))
const LiveDemo = lazy(() => import('./pages/LiveDemo'))
const NotFound = lazy(() => import('./pages/NotFound'))

function FullPageSpinner() {
  return <div className="grid min-h-[50vh] place-items-center"><Spinner className="size-6 text-emerald-500" /></div>
}

/** Each portal opens only with its own session: driver pages need a driver login, admin pages an admin login. */
function RequireAuth({ children, admin }: { children: ReactNode; admin?: boolean }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  const role = admin ? 'admin' : 'driver'
  if (loading) return <FullPageSpinner />
  if (!user || user.role !== role) return <Navigate to={`/login/${role}`} replace state={{ from: location.pathname }} />
  return <>{children}</>
}

export default function App() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/login/driver" element={<PortalLogin portal="driver" />} />
        <Route path="/login/admin" element={<PortalLogin portal="admin" />} />
        <Route path="/register" element={<Register />} />
        <Route path="/app" element={<RequireAuth><AppLayout /></RequireAuth>}>
          <Route index element={<DriverDashboard />} />
          <Route path="find" element={<FindParking />} />
          <Route path="parking/:id" element={<ParkingDetails />} />
          <Route path="parking/:id/book" element={<SlotSelection />} />
          <Route path="bookings" element={<BookingHistory mode="active" />} />
          <Route path="history" element={<BookingHistory mode="history" />} />
          <Route path="bookings/:id" element={<BookingConfirmation />} />
          <Route path="recommendations" element={<AIRecommendations />} />
          <Route path="predictions" element={<AIPredictions />} />
          <Route path="heatmap" element={<DemandHeatmap />} />
          <Route path="vehicles" element={<Vehicles />} />
          <Route path="savings" element={<Savings />} />
          <Route path="profile" element={<Profile />} />
        </Route>
        <Route path="/admin" element={<RequireAuth admin><AppLayout /></RequireAuth>}>
          <Route index element={<AdminDashboard />} />
          <Route path="locations" element={<ManageLocations />} />
          <Route path="parking/:id" element={<ParkingDetails />} />
          <Route path="slots" element={<ManageSlots />} />
          <Route path="bookings" element={<ManageBookings />} />
          <Route path="users" element={<ManageUsers />} />
          <Route path="predictions" element={<AIPredictions admin />} />
          <Route path="recommendations" element={<AIRecommendations />} />
          <Route path="heatmap" element={<DemandHeatmap />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="simulation" element={<Simulation />} />
          <Route path="reports" element={<Reports />} />
          <Route path="settings" element={<AdminSettings />} />
          <Route path="demo" element={<LiveDemo />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  )
}
