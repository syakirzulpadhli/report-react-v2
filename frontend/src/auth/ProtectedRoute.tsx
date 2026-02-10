import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuthStore } from '../authStore'
import { useAuthReady } from './AuthProvider'

export default function ProtectedRoute() {
  const ready = useAuthReady()
  const token = useAuthStore((state) => state.token)
  const currentUser = useAuthStore((state) => state.currentUser)
  const location = useLocation()

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[color:var(--paper)]">
        <div className="w-full max-w-md rounded-2xl border border-[color:var(--line)] bg-white p-6 shadow-soft">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-[color:var(--line)]/40 animate-pulse" />
            <div className="space-y-2 flex-1">
              <div className="h-3 w-24 rounded-full bg-[color:var(--line)]/40 animate-pulse" />
              <div className="h-2 w-40 rounded-full bg-[color:var(--line)]/30 animate-pulse" />
            </div>
          </div>
          <div className="mt-6 space-y-3">
            <div className="h-3 w-32 rounded-full bg-[color:var(--line)]/40 animate-pulse" />
            <div className="h-10 w-full rounded-xl bg-[color:var(--line)]/30 animate-pulse" />
            <div className="h-10 w-full rounded-xl bg-[color:var(--line)]/30 animate-pulse" />
            <div className="h-10 w-full rounded-xl bg-[color:var(--line)]/40 animate-pulse" />
          </div>
        </div>
      </div>
    )
  }

  if (!token || !currentUser) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  return <Outlet />
}
