import { useEffect, useMemo, useState } from 'react'
import { useAuthStore } from '../authStore'
import { apiFetch } from '../api'
import useDebouncedValue from '../hooks/useDebouncedValue'

const monthMap: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
}

const pad2 = (value: number) => String(value).padStart(2, '0')

const toDateInput = (value?: string) => {
  if (!value) return ''
  const trimmed = value.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed

  const alphaMatch = trimmed.match(/^(\d{1,2})-([A-Za-z]{3,})-(\d{4})$/)
  if (alphaMatch) {
    const day = Number(alphaMatch[1])
    const monthKey = alphaMatch[2].slice(0, 3).toLowerCase()
    const month = monthMap[monthKey]
    const year = Number(alphaMatch[3])
    if (month && year) {
      return `${year}-${pad2(month)}-${pad2(day)}`
    }
  }

  const numericMatch = trimmed.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/)
  if (numericMatch) {
    const day = Number(numericMatch[1])
    const month = Number(numericMatch[2])
    const year = Number(numericMatch[3])
    if (month >= 1 && month <= 12) {
      return `${year}-${pad2(month)}-${pad2(day)}`
    }
  }

  return ''
}

type SalutationOption = { id: number; shortLabel: string; fullLabel: string; description?: string }
type RankOption = { id: number; shortLabel: string; fullLabel: string; description?: string }

const getCanonicalShort = (value: string, options: SalutationOption[]) => {
  const match = options.find((item) => item.shortLabel.toLowerCase() === value.toLowerCase())
  return match ? match.shortLabel : value
}

const normalizeSalutations = (list: string[], options: SalutationOption[]) => {
  const cleaned = list.map((item) => item.trim()).filter(Boolean)
  const unique: string[] = []
  cleaned.forEach((item) => {
    const canonical = getCanonicalShort(item, options)
    const exists = unique.some((entry) => entry.toLowerCase() === canonical.toLowerCase())
    if (!exists) unique.push(canonical)
  })

  return unique
}

export default function Profile() {
  const currentUser = useAuthStore((state) => state.currentUser)
  const updateProfile = useAuthStore((state) => state.updateProfile)

  const [name, setName] = useState('')
  const [rank, setRank] = useState('')
  const [rankQuery, setRankQuery] = useState('')
  const [salutationShorts, setSalutationShorts] = useState<string[]>([])
  const [salutationQuery, setSalutationQuery] = useState('')
  const [idNumber, setIdNumber] = useState('')
  const [role, setRole] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [rankOptions, setRankOptions] = useState<RankOption[]>([])
  const [salutationOptions, setSalutationOptions] = useState<SalutationOption[]>([])
  const debouncedSalutationQuery = useDebouncedValue(salutationQuery, 200)
  const debouncedRankQuery = useDebouncedValue(rankQuery, 200)

  useEffect(() => {
    if (!currentUser) return
    setName(currentUser.name ?? '')
    setRank(currentUser.rank ?? '')
    setRankQuery(currentUser.rank ?? '')
    setSalutationShorts(
      normalizeSalutations(currentUser.salutations?.map((item) => item.shortLabel) ?? [], salutationOptions),
    )
    setIdNumber(currentUser.idNumber ?? '')
    setRole(currentUser.role ?? '')
    setBirthDate(toDateInput(currentUser.birthDate ?? ''))
    setEmail(currentUser.email ?? '')
    setPhone(currentUser.phone ?? '')
  }, [currentUser, salutationOptions])

  useEffect(() => {
    let active = true
    const loadOptions = async () => {
      try {
        const [rankRes, salRes] = await Promise.all([
          apiFetch('/meta/ranks'),
          apiFetch('/meta/salutations'),
        ])

        if (rankRes.ok) {
          const data = (await rankRes.json()) as {
            ok: boolean
            items?: RankOption[]
          }
          if (data.ok && data.items && active) {
            setRankOptions(data.items)
          }
        }

        if (salRes.ok) {
          const data = (await salRes.json()) as {
            ok: boolean
            items?: SalutationOption[]
          }
          if (data.ok && data.items && active) {
            setSalutationOptions(data.items)
          }
        }
      } catch {
        // ignore
      }
    }

    loadOptions()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (salutationOptions.length === 0) return
    setSalutationShorts((prev) => normalizeSalutations(prev, salutationOptions))
  }, [salutationOptions])

  const mergedRankOptions = useMemo(() => {
    const map = new Map<string, RankOption>()
    rankOptions.forEach((item) => map.set(item.shortLabel, item))
    if (rank && !map.has(rank)) {
      map.set(rank, { id: -1, shortLabel: rank, fullLabel: '' })
    }
    return Array.from(map.values())
  }, [rankOptions, rank])

  const mergedSalutationOptions = useMemo(() => {
    const map = new Map<string, SalutationOption>()
    salutationOptions.forEach((item) => map.set(item.shortLabel, item))
    currentUser?.salutations?.forEach((item) =>
      map.set(item.shortLabel, { id: -1, shortLabel: item.shortLabel, fullLabel: item.fullLabel }),
    )
    salutationShorts.forEach((shortLabel) => {
      if (!map.has(shortLabel)) {
        map.set(shortLabel, { id: -1, shortLabel, fullLabel: '' })
      }
    })
    return Array.from(map.values())
  }, [salutationOptions, currentUser, salutationShorts])

  const filteredSalutations = useMemo(() => {
    const query = debouncedSalutationQuery.trim().toLowerCase()
    if (!query) return mergedSalutationOptions
    return mergedSalutationOptions.filter((item) =>
      `${item.shortLabel} ${item.fullLabel}`.toLowerCase().includes(query),
    )
  }, [mergedSalutationOptions, debouncedSalutationQuery])

  const orderedSalutations = useMemo(() => {
    if (filteredSalutations.length === 0) return filteredSalutations
    const selectedOrder = new Map(
      salutationShorts.map((item, index) => [item.toLowerCase(), index]),
    )
    const selectedSet = new Set(selectedOrder.keys())
    return [...filteredSalutations].sort((a, b) => {
      const aKey = a.shortLabel.toLowerCase()
      const bKey = b.shortLabel.toLowerCase()
      const aSelected = selectedSet.has(aKey)
      const bSelected = selectedSet.has(bKey)
      if (aSelected && bSelected) {
        return (selectedOrder.get(aKey) ?? 0) - (selectedOrder.get(bKey) ?? 0)
      }
      if (aSelected) return -1
      if (bSelected) return 1
      return a.shortLabel.localeCompare(b.shortLabel)
    })
  }, [filteredSalutations, salutationShorts])

  const filteredRanks = useMemo(() => {
    const query = debouncedRankQuery.trim().toLowerCase()
    if (!query) return mergedRankOptions
    return mergedRankOptions.filter((item) =>
      `${item.shortLabel} ${item.fullLabel}`.toLowerCase().includes(query),
    )
  }, [mergedRankOptions, debouncedRankQuery])

  const salutationDisplay = salutationShorts.length
    ? salutationShorts
        .map((shortLabel) => {
          const option = mergedSalutationOptions.find((item) => item.shortLabel === shortLabel)
          if (!option) return shortLabel
          return option.fullLabel
            ? `${option.shortLabel} - ${option.fullLabel}`
            : option.shortLabel
        })
        .join(', ')
    : '-'

  const rankDisplay = (() => {
    const option = mergedRankOptions.find((item) => item.shortLabel === rank)
    if (!option) return rank || '-'
    return option.fullLabel ? `${option.shortLabel} - ${option.fullLabel}` : option.shortLabel
  })()

  const resetForm = () => {
    if (!currentUser) return
    setName(currentUser.name ?? '')
    setRank(currentUser.rank ?? '')
    setRankQuery(currentUser.rank ?? '')
    setSalutationShorts(
      normalizeSalutations(currentUser.salutations?.map((item) => item.shortLabel) ?? [], salutationOptions),
    )
    setIdNumber(currentUser.idNumber ?? '')
    setRole(currentUser.role ?? '')
    setBirthDate(toDateInput(currentUser.birthDate ?? ''))
    setEmail(currentUser.email ?? '')
    setPhone(currentUser.phone ?? '')
    setSalutationQuery('')
  }

  const toggleSalutation = (shortLabel: string) => {
    setSalutationShorts((prev) => {
      const next = prev.includes(shortLabel)
        ? prev.filter((item) => item !== shortLabel)
        : [...prev, shortLabel]
      return normalizeSalutations(next, salutationOptions)
    })
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!updateProfile) return
    setSaving(true)
    const result = await updateProfile({
      name,
      rank,
      salutationShorts,
      role,
      birthDate,
      email,
      phone,
    })
    setSaving(false)
    if (!result.ok) {
      setNotice(result.error)
      return
    }
    setNotice('Profile updated.')
    setIsEditing(false)
  }

  return (
    <div className="mx-auto w-full max-w-4xl">
      <section className="card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="section-title">Profile</p>
            <h1 className="mt-2 text-2xl font-semibold">Your details</h1>
            <p className="mt-2 text-sm text-[color:var(--muted)]">
              Update your contact information for reporting access.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {isEditing ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    resetForm()
                    setNotice(null)
                    setIsEditing(false)
                  }}
                  disabled={saving}
                  className="rounded-full border border-[color:var(--line)] px-4 py-2 text-sm font-semibold text-[color:var(--ink)] hover:bg-[color:var(--paper)]"
                >
                  Cancel
                </button>
                <button type="submit" form="profile-form" className="primary-button" disabled={saving}>
                  {saving && <span className="spinner spinner-sm" aria-hidden="true" />}
                  {saving ? 'Saving...' : 'Save changes'}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setIsEditing(true)
                  setNotice(null)
                }}
                className="primary-button"
              >
                Edit profile
              </button>
            )}
          </div>
        </div>

        <form id="profile-form" className="mt-6 space-y-6" onSubmit={handleSubmit} aria-busy={saving}>
          <div>
            <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
              Full name
            </label>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              readOnly={!isEditing}
              className={`mt-2 w-full rounded-xl border border-[color:var(--line)] px-3 py-2 text-sm ${
                isEditing ? 'bg-white' : 'bg-[color:var(--paper)] text-[color:var(--muted)]'
              }`}
            />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
                Salutations
              </label>
              {isEditing ? (
                <div className="mt-2 rounded-xl border border-[color:var(--line)] bg-white p-3">
                  <input
                    value={salutationQuery}
                    onChange={(event) => setSalutationQuery(event.target.value)}
                    className="w-full rounded-lg border border-[color:var(--line)] px-3 py-2 text-sm"
                    placeholder="Search salutations"
                  />
                  <div className="mt-3 flex flex-wrap gap-2">
                    {salutationShorts.length === 0 && (
                      <span className="text-xs text-[color:var(--muted)]">None selected</span>
                    )}
                    {salutationShorts.map((shortLabel) => (
                      <span
                        key={shortLabel}
                        className="rounded-full bg-[color:var(--paper)] px-3 py-1 text-xs text-[color:var(--ink)]"
                      >
                        {shortLabel}
                      </span>
                    ))}
                  </div>
                  <div className="mt-3 max-h-40 space-y-1 overflow-y-auto">
                    {orderedSalutations.map((option) => {
                      const isSelected = salutationShorts.includes(option.shortLabel)
                      return (
                        <button
                          key={`${option.shortLabel}-${option.fullLabel}`}
                          type="button"
                          onClick={() => toggleSalutation(option.shortLabel)}
                          className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition ${
                            isSelected
                              ? 'bg-[color:var(--paper)] text-[color:var(--ink)]'
                              : 'hover:bg-[color:var(--paper)] text-[color:var(--ink)]'
                          }`}
                        >
                          <div>
                            <div className="font-semibold">{option.shortLabel}</div>
                            <div className="text-xs text-[color:var(--muted)]">
                              {option.fullLabel || 'No full label'}
                            </div>
                          </div>
                          <span className="text-xs text-[color:var(--muted)]">
                            {isSelected ? 'Selected' : ''}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : (
                <input
                  value={salutationDisplay}
                  readOnly
                  className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-[color:var(--paper)] px-3 py-2 text-sm text-[color:var(--muted)]"
                />
              )}
            </div>
            <div>
              <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
                Rank
              </label>
              {isEditing ? (
                <div className="mt-2 rounded-xl border border-[color:var(--line)] bg-white p-3">
                  <input
                    value={rankQuery}
                    onChange={(event) => {
                      setRankQuery(event.target.value)
                      setRank(event.target.value)
                    }}
                    className="w-full rounded-lg border border-[color:var(--line)] px-3 py-2 text-sm"
                    placeholder="Search ranks"
                  />
                  <div className="mt-3 max-h-40 space-y-1 overflow-y-auto">
                    {filteredRanks.map((option) => (
                      <button
                        key={`${option.shortLabel}-${option.fullLabel}`}
                        type="button"
                        onClick={() => {
                          setRank(option.shortLabel)
                          setRankQuery(option.shortLabel)
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition ${
                          option.shortLabel === rank
                            ? 'bg-[color:var(--paper)] text-[color:var(--ink)]'
                            : 'hover:bg-[color:var(--paper)] text-[color:var(--ink)]'
                        }`}
                      >
                        <div>
                          <div className="font-semibold">{option.shortLabel}</div>
                          <div className="text-xs text-[color:var(--muted)]">
                            {option.fullLabel || 'No full label'}
                          </div>
                        </div>
                        <span className="text-xs text-[color:var(--muted)]">
                          {option.shortLabel === rank ? 'Selected' : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <input
                  value={rankDisplay}
                  readOnly
                  className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-[color:var(--paper)] px-3 py-2 text-sm text-[color:var(--muted)]"
                />
              )}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
                Military ID
              </label>
              <input
                value={idNumber}
                readOnly
                className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-[color:var(--paper)] px-3 py-2 text-sm text-[color:var(--muted)]"
              />
            </div>
            <div>
              <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
                Role / Position
              </label>
              <input
                value={role}
                onChange={(event) => setRole(event.target.value)}
                readOnly={!isEditing}
                placeholder={isEditing ? 'Optional' : '-'}
                className={`mt-2 w-full rounded-xl border border-[color:var(--line)] px-3 py-2 text-sm ${
                  isEditing ? 'bg-white' : 'bg-[color:var(--paper)] text-[color:var(--muted)]'
                }`}
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                readOnly={!isEditing}
                className={`mt-2 w-full rounded-xl border border-[color:var(--line)] px-3 py-2 text-sm ${
                  isEditing ? 'bg-white' : 'bg-[color:var(--paper)] text-[color:var(--muted)]'
                }`}
                placeholder="Optional"
              />
            </div>
            <div>
              <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
                Phone
              </label>
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                readOnly={!isEditing}
                className={`mt-2 w-full rounded-xl border border-[color:var(--line)] px-3 py-2 text-sm ${
                  isEditing ? 'bg-white' : 'bg-[color:var(--paper)] text-[color:var(--muted)]'
                }`}
                placeholder="Optional"
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
                Date of birth
              </label>
              {isEditing ? (
                <input
                  type="date"
                  value={birthDate}
                  onChange={(event) => setBirthDate(event.target.value)}
                  className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
                />
              ) : (
                <input
                  value={birthDate || '-'}
                  readOnly
                  className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-[color:var(--paper)] px-3 py-2 text-sm text-[color:var(--muted)]"
                />
              )}
            </div>
          </div>

          {notice && <div className="text-sm text-[color:var(--accent)]">{notice}</div>}
        </form>
      </section>
    </div>
  )
}
