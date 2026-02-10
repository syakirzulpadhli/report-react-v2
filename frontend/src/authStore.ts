import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { User } from './types'
const API_BASE = import.meta.env.VITE_API_URL ?? '/api'

const RANK_OPTIONS = [
  'Jeneral (JEN)',
  'Leftenan Jeneral (LT JEN)',
  'Mejar Jeneral (MEJ JEN)',
  'Brigedier Jeneral (BRIG JEN)',
  'Kolonel (KOL)',
  'Leftenan Kolonel (LT KOL)',
  'Mejar (MEJ)',
  'Kapten (KAPT)',
  'Leftenan (LT)',
  'Leftenan Muda (LT MUDA)',
  'Pegawai Kadet (PK)',
  'Pegawai Waran 1 (PW1)',
  'Pegawai Waran 2 (PW2)',
  'Sarjan Mejar (SM)',
  'Sarjan (SJN)',
  'Koperal (KPL)',
  'Lans Koperal (L/KPL)',
  'Prebet (PBT)',
  'Awam',
]

export const getRankOptions = () => RANK_OPTIONS

type RegisterPayload = {
  name: string
  email?: string
  password: string
  rank: string
  phone?: string
  idNumber: string
}

type AuthResult = { ok: true } | { ok: false; error: string }
type UpdateProfilePayload = {
  name: string
  email?: string
  phone?: string
  rank?: string
  salutationShorts?: string[]
  idNumber?: string
  role?: string
  birthDate?: string
}

type AuthState = {
  token?: string
  currentUser?: User
  login: (idNumber: string, password: string) => Promise<AuthResult>
  register: (payload: RegisterPayload) => Promise<AuthResult>
  updateProfile: (payload: UpdateProfilePayload) => Promise<AuthResult>
  fetchMe: () => Promise<void>
  logout: () => void
}

const parseError = async (response: Response) => {
  try {
    const data = await response.json()
    if (data && typeof data.error === 'string') {
      return data.error
    }
  } catch {
    // ignore
  }
  return 'Request failed.'
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      token: undefined,
      currentUser: undefined,
      login: async (idNumber, password) => {
        try {
          const response = await fetch(`${API_BASE}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idNumber, password }),
          })
          if (!response.ok) {
            return { ok: false, error: await parseError(response) }
          }
          const data = (await response.json()) as { ok: boolean; user?: User; token?: string }
          if (!data.ok || !data.user || !data.token) {
            return { ok: false, error: 'Login failed.' }
          }
          set({ currentUser: data.user, token: data.token })
          return { ok: true }
        } catch {
          return { ok: false, error: 'Unable to reach server.' }
        }
      },
      register: async (payload) => {
        try {
          const response = await fetch(`${API_BASE}/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
          if (!response.ok) {
            return { ok: false, error: await parseError(response) }
          }
          const data = (await response.json()) as { ok: boolean; user?: User; token?: string }
          if (!data.ok || !data.user || !data.token) {
            return { ok: false, error: 'Registration failed.' }
          }
          set({ currentUser: data.user, token: data.token })
          return { ok: true }
        } catch {
          return { ok: false, error: 'Unable to reach server.' }
        }
      },
      updateProfile: async (payload) => {
        try {
          const token = get().token
          if (!token) {
            return { ok: false, error: 'Session expired.' }
          }
          const response = await fetch(`${API_BASE}/auth/me`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(payload),
          })
          if (!response.ok) {
            if (response.status === 401) {
              set({ currentUser: undefined, token: undefined })
            }
            return { ok: false, error: await parseError(response) }
          }
          const data = (await response.json()) as { ok: boolean; user?: User }
          if (!data.ok || !data.user) {
            return { ok: false, error: 'Update failed.' }
          }
          set({ currentUser: data.user })
          return { ok: true }
        } catch {
          return { ok: false, error: 'Unable to reach server.' }
        }
      },
      fetchMe: async () => {
        try {
          const token = get().token
          if (!token) {
            set({ currentUser: undefined, token: undefined })
            return
          }
          const response = await fetch(`${API_BASE}/auth/me`, {
            headers: { Authorization: `Bearer ${token}` },
          })
          if (!response.ok) {
            set({ currentUser: undefined, token: undefined })
            return
          }
          const data = (await response.json()) as { ok: boolean; user?: User }
          if (data.ok && data.user) {
            set({ currentUser: data.user })
          } else {
            set({ currentUser: undefined, token: undefined })
          }
        } catch {
          set({ currentUser: undefined, token: undefined })
        }
      },
      logout: () => set({ currentUser: undefined, token: undefined }),
    }),
    {
      name: 'report_ui_auth_v2',
      version: 1,
      partialize: (state) => ({ currentUser: state.currentUser, token: state.token }),
    },
  ),
)
