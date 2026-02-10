import { memo, useMemo, type ReactNode, type KeyboardEvent } from 'react'
import type { ReportDefinition } from '../types'
import { normalizeDefinition } from '../utils'

type ExtraHeader = {
  id: string
  label: ReactNode
  align?: 'left' | 'center' | 'right'
  className?: string
}

type TableHeaderProps = {
  definition: ReportDefinition
  onGroupClick?: (groupId: string) => void
  onColumnClick?: (columnId: string) => void
  extraHeaders?: ExtraHeader[]
}

const baseHeaderClass =
  'border border-[color:var(--line)] bg-white px-3 py-3 text-left font-semibold truncate'
const groupHeaderClass =
  'border border-[color:var(--line)] bg-[color:var(--paper-strong)] px-3 py-1.5 text-center text-[11px] font-semibold tracking-[0.18em] text-[color:var(--muted)] truncate'
const interactiveHeaderClass =
  'cursor-pointer transition hover:bg-[color:var(--paper)] focus-visible:ring-2 focus-visible:ring-[color:var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--paper)]'

const alignClass = (align?: 'left' | 'center' | 'right') => {
  if (align === 'center') return 'text-center'
  if (align === 'right') return 'text-right'
  return 'text-left'
}

const handleKeyPress = (event: KeyboardEvent<HTMLElement>, handler?: () => void) => {
  if (!handler) return
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    handler()
  }
}

function TableHeader({
  definition,
  onGroupClick,
  onColumnClick,
  extraHeaders,
}: TableHeaderProps) {
  const normalized = useMemo(() => normalizeDefinition(definition), [definition])
  const groups = normalized.groups.filter((group) => group.columns.length > 0)
  const hasGroups = groups.length > 0
  const rowSpan = hasGroups ? 2 : 1

  return (
    <thead>
      <tr>
        {normalized.standaloneColumns.map((column) => (
          <th
            key={column.id}
            rowSpan={rowSpan}
            onClick={onColumnClick ? () => onColumnClick(column.id) : undefined}
            onKeyDown={
              onColumnClick
                ? (event) => handleKeyPress(event, () => onColumnClick(column.id))
                : undefined
            }
            role={onColumnClick ? 'button' : undefined}
            tabIndex={onColumnClick ? 0 : undefined}
            className={`${baseHeaderClass} ${onColumnClick ? interactiveHeaderClass : ''}`}
          >
            {column.label}
          </th>
        ))}
        {groups.map((group) => (
          <th
            key={group.id}
            colSpan={group.columns.length}
            onClick={onGroupClick ? () => onGroupClick(group.id) : undefined}
            onKeyDown={
              onGroupClick
                ? (event) => handleKeyPress(event, () => onGroupClick(group.id))
                : undefined
            }
            role={onGroupClick ? 'button' : undefined}
            tabIndex={onGroupClick ? 0 : undefined}
            className={`${groupHeaderClass} ${onGroupClick ? interactiveHeaderClass : ''}`}
          >
            {group.label}
          </th>
        ))}
        {extraHeaders?.map((extra) => (
          <th
            key={extra.id}
            rowSpan={rowSpan}
            className={`${baseHeaderClass} ${alignClass(extra.align)} ${extra.className ?? ''}`}
          >
            {extra.label}
          </th>
        ))}
      </tr>
      {hasGroups && (
        <tr>
          {groups.flatMap((group) =>
            group.columns.map((column) => (
              <th
                key={column.id}
                onClick={onColumnClick ? () => onColumnClick(column.id) : undefined}
                onKeyDown={
                  onColumnClick
                    ? (event) => handleKeyPress(event, () => onColumnClick(column.id))
                    : undefined
                }
                role={onColumnClick ? 'button' : undefined}
                tabIndex={onColumnClick ? 0 : undefined}
                className={`${baseHeaderClass} ${onColumnClick ? interactiveHeaderClass : ''}`}
              >
                {column.label}
              </th>
            )),
          )}
        </tr>
      )}
    </thead>
  )
}

export default memo(TableHeader)
