import { useAuthStore } from './authStore'

type ApiOptions = RequestInit & {
  skipAuth?: boolean
}

const API_BASE = import.meta.env.VITE_API_URL ?? '/api'

export const apiFetch = async (path: string, options: ApiOptions = {}) => {
  const { skipAuth, headers, ...rest } = options
  const token = useAuthStore.getState().token

  const response = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...(headers ?? {}),
      ...(skipAuth || !token ? {} : { Authorization: `Bearer ${token}` }),
    },
  })

  if (response.status === 401) {
    useAuthStore.getState().logout()
    if (!window.location.pathname.startsWith('/login')) {
      window.location.assign('/login')
    }
  }

  return response
}
