import { Navigate, Route, Routes } from 'react-router-dom'
import { lazy, Suspense } from 'react'
import AppLayout from './components/Layout'
import AuthLayout from './components/AuthLayout'
import { AuthProvider } from './auth/AuthProvider'
import ProtectedRoute from './auth/ProtectedRoute'

const Dashboard = lazy(() => import('./pages/Dashboard'))
const ReportTypesList = lazy(() => import('./pages/ReportTypesList'))
const ReportTypeBuilder = lazy(() => import('./pages/ReportTypeBuilder'))
const ReportsList = lazy(() => import('./pages/ReportsList'))
const ReportsNew = lazy(() => import('./pages/ReportsNew'))
const ReportEditor = lazy(() => import('./pages/ReportEditor'))
const Login = lazy(() => import('./pages/Login'))
const Register = lazy(() => import('./pages/Register'))
const Profile = lazy(() => import('./pages/Profile'))
const Settings = lazy(() => import('./pages/Settings'))

const RouteFallback = () => (
  <div className="p-6 text-sm text-[color:var(--muted)]">Loading...</div>
)

export default function App() {
  return (
    <AuthProvider>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route element={<AuthLayout />}>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/report-types" element={<ReportTypesList />} />
              <Route path="/report-types/new" element={<ReportTypeBuilder />} />
              <Route path="/report-types/:id/edit" element={<ReportTypeBuilder />} />
              <Route path="/reports" element={<ReportsList />} />
              <Route path="/reports/new" element={<ReportsNew />} />
              <Route path="/reports/:id" element={<ReportEditor />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/settings" element={<Settings />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Suspense>
    </AuthProvider>
  )
}
