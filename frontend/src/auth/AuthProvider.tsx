import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { useAuthStore } from '../authStore'

type AuthContextValue = {
  ready: boolean
}

const AuthContext = createContext<AuthContextValue>({ ready: false })

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((state) => state.token)
  const fetchMe = useAuthStore((state) => state.fetchMe)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let active = true
    const hydrate = async () => {
      if (token) {
        await fetchMe()
      }
      if (active) {
        setReady(true)
      }
    }
    hydrate()
    return () => {
      active = false
    }
  }, [token, fetchMe])

  const value = useMemo(() => ({ ready }), [ready])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuthReady = () => useContext(AuthContext).ready
