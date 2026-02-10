import { useEffect, useState } from 'react'
import { apiFetch } from '../api'

type Salutation = { id: number; shortLabel: string; fullLabel: string; description?: string }
type Rank = { id: number; shortLabel: string; fullLabel: string; description?: string }

type TabKey = 'salutations' | 'ranks'

const normalize = (value: string) => value.trim()

export default function Settings() {
  const [activeTab, setActiveTab] = useState<TabKey>('salutations')
  const [salutations, setSalutations] = useState<Salutation[]>([])
  const [ranks, setRanks] = useState<Rank[]>([])
  const [newShort, setNewShort] = useState('')
  const [newFull, setNewFull] = useState('')
  const [newDescription, setNewDescription] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editingShort, setEditingShort] = useState('')
  const [editingFull, setEditingFull] = useState('')
  const [editingDescription, setEditingDescription] = useState('')
  const [loading, setLoading] = useState(false)
  const [pendingAction, setPendingAction] = useState<{
    kind: 'add' | 'edit' | 'delete'
    id?: number
  } | null>(null)

  const loadSalutations = async () => {
    setLoading(true)
    const response = await apiFetch('/meta/salutations')
    setLoading(false)
    if (!response.ok) {
      setNotice('Unable to load salutations.')
      return
    }
    const data = (await response.json()) as { ok: boolean; items?: Salutation[] }
    if (data.ok && data.items) {
      setSalutations(data.items)
    }
  }

  const loadRanks = async () => {
    setLoading(true)
    const response = await apiFetch('/meta/ranks')
    setLoading(false)
    if (!response.ok) {
      setNotice('Unable to load ranks.')
      return
    }
    const data = (await response.json()) as { ok: boolean; items?: Rank[] }
    if (data.ok && data.items) {
      setRanks(data.items)
    }
  }

  useEffect(() => {
    loadSalutations()
    loadRanks()
  }, [])

  const validateItem = (
    items: { id: number; shortLabel: string; fullLabel: string }[],
    shortLabel: string,
    fullLabel: string,
    ignoreId?: number,
  ) => {
    const shortValue = normalize(shortLabel)
    const fullValue = normalize(fullLabel)
    if (!shortValue || !fullValue) {
      setNotice('Short and full labels are required.')
      return false
    }
    const shortExists = items.some(
      (item) => item.id !== ignoreId && item.shortLabel.toLowerCase() === shortValue.toLowerCase(),
    )
    const fullExists = items.some(
      (item) => item.id !== ignoreId && item.fullLabel.toLowerCase() === fullValue.toLowerCase(),
    )
    if (shortExists || fullExists) {
      setNotice('Entry already exists.')
      return false
    }
    return true
  }

  const handleAddSalutation = async () => {
    const shortLabel = normalize(newShort)
    const fullLabel = normalize(newFull)
    if (!validateItem(salutations, shortLabel, fullLabel)) return
    if (pendingAction) return

    const description = normalize(newDescription)
    setPendingAction({ kind: 'add' })
    setNotice(null)
    try {
      const response = await apiFetch('/meta/salutations', {
        method: 'POST',
        body: JSON.stringify({ shortLabel, fullLabel, description }),
      })
      if (!response.ok) {
        setNotice('Failed to add salutation.')
        return
      }
      const data = (await response.json()) as { ok: boolean; item?: Salutation }
      const item = data.item
      if (data.ok && item) {
        setSalutations((prev) =>
          [...prev, item].sort((a, b) => a.shortLabel.localeCompare(b.shortLabel)),
        )
        setNewShort('')
        setNewFull('')
        setNewDescription('')
        setNotice(null)
      }
    } finally {
      setPendingAction(null)
    }
  }

  const handleEditSalutation = async (id: number) => {
    const shortLabel = normalize(editingShort)
    const fullLabel = normalize(editingFull)
    if (!validateItem(salutations, shortLabel, fullLabel, id)) return
    if (pendingAction) return

    const description = normalize(editingDescription)
    setPendingAction({ kind: 'edit', id })
    setNotice(null)
    try {
      const response = await apiFetch(`/meta/salutations/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ shortLabel, fullLabel, description }),
      })
      if (!response.ok) {
        setNotice('Failed to update salutation.')
        return
      }
      const data = (await response.json()) as { ok: boolean; item?: Salutation }
      const item = data.item
      if (data.ok && item) {
        setSalutations((prev) =>
          prev.map((entry) => (entry.id === id ? item : entry)).sort((a, b) => a.shortLabel.localeCompare(b.shortLabel)),
        )
        setEditingId(null)
        setEditingShort('')
        setEditingFull('')
        setEditingDescription('')
        setNotice(null)
      }
    } finally {
      setPendingAction(null)
    }
  }

  const handleDeleteSalutation = async (id: number) => {
    if (pendingAction) return
    setPendingAction({ kind: 'delete', id })
    setNotice(null)
    try {
      const response = await apiFetch(`/meta/salutations/${id}`, { method: 'DELETE' })
      if (!response.ok) {
        setNotice('Failed to delete salutation.')
        return
      }
      setSalutations((prev) => prev.filter((item) => item.id !== id))
      setNotice(null)
    } finally {
      setPendingAction(null)
    }
  }

  const handleAddRank = async () => {
    const shortLabel = normalize(newShort)
    const fullLabel = normalize(newFull)
    if (!validateItem(ranks, shortLabel, fullLabel)) return
    if (pendingAction) return

    const description = normalize(newDescription)
    setPendingAction({ kind: 'add' })
    setNotice(null)
    try {
      const response = await apiFetch('/meta/ranks', {
        method: 'POST',
        body: JSON.stringify({ shortLabel, fullLabel, description }),
      })
      if (!response.ok) {
        setNotice('Failed to add rank.')
        return
      }
      const data = (await response.json()) as { ok: boolean; item?: Rank }
      const item = data.item
      if (data.ok && item) {
        setRanks((prev) =>
          [...prev, item].sort((a, b) => a.shortLabel.localeCompare(b.shortLabel)),
        )
        setNewShort('')
        setNewFull('')
        setNewDescription('')
        setNotice(null)
      }
    } finally {
      setPendingAction(null)
    }
  }

  const handleEditRank = async (id: number) => {
    const shortLabel = normalize(editingShort)
    const fullLabel = normalize(editingFull)
    if (!validateItem(ranks, shortLabel, fullLabel, id)) return
    if (pendingAction) return

    const description = normalize(editingDescription)
    setPendingAction({ kind: 'edit', id })
    setNotice(null)
    try {
      const response = await apiFetch(`/meta/ranks/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ shortLabel, fullLabel, description }),
      })
      if (!response.ok) {
        setNotice('Failed to update rank.')
        return
      }
      const data = (await response.json()) as { ok: boolean; item?: Rank }
      const item = data.item
      if (data.ok && item) {
        setRanks((prev) =>
          prev.map((entry) => (entry.id === id ? item : entry)).sort((a, b) => a.shortLabel.localeCompare(b.shortLabel)),
        )
        setEditingId(null)
        setEditingShort('')
        setEditingFull('')
        setEditingDescription('')
        setNotice(null)
      }
    } finally {
      setPendingAction(null)
    }
  }

  const handleDeleteRank = async (id: number) => {
    if (pendingAction) return
    setPendingAction({ kind: 'delete', id })
    setNotice(null)
    try {
      const response = await apiFetch(`/meta/ranks/${id}`, { method: 'DELETE' })
      if (!response.ok) {
        setNotice('Failed to delete rank.')
        return
      }
      setRanks((prev) => prev.filter((item) => item.id !== id))
      setNotice(null)
    } finally {
      setPendingAction(null)
    }
  }

  const startEdit = (item: { id: number; shortLabel: string; fullLabel: string; description?: string }) => {
    setEditingId(item.id)
    setEditingShort(item.shortLabel)
    setEditingFull(item.fullLabel)
    setEditingDescription(item.description ?? '')
    setNotice(null)
  }

  const handleTabChange = (tab: TabKey) => {
    if (pendingAction) return
    setActiveTab(tab)
    setNotice(null)
    setEditingId(null)
    setEditingShort('')
    setEditingFull('')
    setEditingDescription('')
    setNewShort('')
    setNewFull('')
    setNewDescription('')
  }

  const activeItems = activeTab === 'salutations' ? salutations : ranks
  const addHandler = activeTab === 'salutations' ? handleAddSalutation : handleAddRank
  const editHandler = activeTab === 'salutations' ? handleEditSalutation : handleEditRank
  const deleteHandler = activeTab === 'salutations' ? handleDeleteSalutation : handleDeleteRank
  const isPending = pendingAction !== null
  const isAddPending = pendingAction?.kind === 'add'
  const isEditPending = pendingAction?.kind === 'edit'
  const isDeletePending = pendingAction?.kind === 'delete'
  const pendingLabel =
    pendingAction?.kind === 'add'
      ? `Adding ${activeTab}...`
      : pendingAction?.kind === 'edit'
        ? `Saving ${activeTab}...`
        : pendingAction?.kind === 'delete'
          ? `Deleting ${activeTab}...`
          : null

  return (
    <div className="space-y-6">
      <div>
        <p className="section-title">Settings</p>
        <h1 className="mt-2 text-2xl font-semibold">Master data</h1>
        <p className="mt-2 text-sm text-[color:var(--muted)]">
          Manage system master data used across modules.
        </p>
      </div>

      <div className="card p-4">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'salutations', label: 'Salutations' },
              { id: 'ranks', label: 'Ranks' },
            ] as { id: TabKey; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabChange(tab.id)}
              disabled={isPending}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                activeTab === tab.id
                  ? 'bg-[color:var(--ink)] text-white'
                  : 'border border-[color:var(--line)] text-[color:var(--ink)] hover:bg-[color:var(--paper)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <section className="card p-6 space-y-6">
        <div>
          <p className="text-sm font-semibold text-[color:var(--ink)]">
            {activeTab === 'salutations' ? 'Salutations' : 'Ranks'}
          </p>
          <p className="text-xs text-[color:var(--muted)]">
            Define the short and full version for each entry.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-[1fr_1.4fr_1.6fr_auto] items-end">
          <div>
            <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
              Short form
            </label>
            <input
              value={newShort}
              onChange={(event) => setNewShort(event.target.value)}
              disabled={isPending}
              className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
              placeholder={activeTab === 'salutations' ? 'Dr' : 'LT'}
            />
          </div>
          <div>
            <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
              Full form
            </label>
            <input
              value={newFull}
              onChange={(event) => setNewFull(event.target.value)}
              disabled={isPending}
              className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
              placeholder={activeTab === 'salutations' ? 'Doctor' : 'Leftenan'}
            />
          </div>
          <div>
            <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
              Description (optional)
            </label>
            <input
              value={newDescription}
              onChange={(event) => setNewDescription(event.target.value)}
              disabled={isPending}
              className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
              placeholder="Optional notes"
            />
          </div>
          <button
            type="button"
            className="primary-button"
            onClick={addHandler}
            disabled={isPending || loading}
          >
            {isAddPending && <span className="spinner spinner-sm" aria-hidden="true" />}
            {isAddPending ? 'Adding' : 'Add'} {activeTab === 'salutations' ? 'salutation' : 'rank'}
          </button>
        </div>

        {notice && <div className="text-sm text-[color:var(--accent)]">{notice}</div>}
        {pendingLabel && (
          <div className="flex items-center gap-2 text-xs text-[color:var(--muted)]">
            <span className="spinner spinner-sm" aria-hidden="true" />
            {pendingLabel}
          </div>
        )}

        <div className="border border-[color:var(--line)] rounded-2xl overflow-hidden">
          <div className="grid grid-cols-[0.6fr_1.1fr_1.5fr_auto] gap-4 bg-[color:var(--paper)] px-4 py-3 text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
            <span>Short</span>
            <span>Full</span>
            <span>Description</span>
            <span>Actions</span>
          </div>
          <div className="divide-y divide-[color:var(--line)]">
            {loading && (
              <div className="px-4 py-4 text-sm text-[color:var(--muted)]">
                Loading {activeTab}...
              </div>
            )}
            {!loading && activeItems.length === 0 && (
              <div className="px-4 py-4 text-sm text-[color:var(--muted)]">
                No {activeTab} yet.
              </div>
            )}
            {!loading &&
              activeItems.map((item) => {
                const isRowEditPending = isEditPending && pendingAction?.id === item.id
                const isRowDeletePending = isDeletePending && pendingAction?.id === item.id
                return (
                  <div key={item.id} className="grid grid-cols-[0.6fr_1.1fr_1.5fr_auto] items-center gap-4 px-4 py-3">
                    {editingId === item.id ? (
                      <>
                        <input
                          value={editingShort}
                          onChange={(event) => setEditingShort(event.target.value)}
                          disabled={isPending}
                          className="w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
                        />
                        <input
                          value={editingFull}
                          onChange={(event) => setEditingFull(event.target.value)}
                          disabled={isPending}
                          className="w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
                        />
                        <input
                          value={editingDescription}
                          onChange={(event) => setEditingDescription(event.target.value)}
                          disabled={isPending}
                          className="w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
                        />
                      </>
                    ) : (
                      <>
                        <span className="text-sm text-[color:var(--ink)]">{item.shortLabel}</span>
                        <span className="text-sm text-[color:var(--ink)]">{item.fullLabel}</span>
                        <span className="text-sm text-[color:var(--muted)]">
                          {item.description || '-'}
                        </span>
                      </>
                    )}
                    <div className="flex items-center gap-2">
                      {editingId === item.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => editHandler(item.id)}
                            disabled={isPending}
                            className="inline-flex items-center gap-2 rounded-full border border-[color:var(--line)] px-3 py-1 text-xs font-semibold text-[color:var(--ink)] hover:bg-[color:var(--paper)]"
                          >
                            {isRowEditPending && <span className="spinner spinner-sm" aria-hidden="true" />}
                            {isRowEditPending ? 'Saving...' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null)
                              setEditingShort('')
                              setEditingFull('')
                              setEditingDescription('')
                            }}
                            disabled={isPending}
                            className="rounded-full border border-[color:var(--line)] px-3 py-1 text-xs font-semibold text-[color:var(--muted)] hover:bg-[color:var(--paper)]"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => startEdit(item)}
                            disabled={isPending}
                            className="rounded-full border border-[color:var(--line)] px-3 py-1 text-xs font-semibold text-[color:var(--ink)] hover:bg-[color:var(--paper)]"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteHandler(item.id)}
                            disabled={isPending}
                            className="inline-flex items-center gap-2 rounded-full border border-[color:var(--line)] px-3 py-1 text-xs font-semibold text-[color:var(--accent)] hover:bg-[color:var(--paper)]"
                          >
                            {isRowDeletePending && <span className="spinner spinner-sm" aria-hidden="true" />}
                            {isRowDeletePending ? 'Deleting...' : 'Delete'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
          </div>
        </div>
      </section>
    </div>
  )
}
