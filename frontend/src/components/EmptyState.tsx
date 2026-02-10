import { ReactNode } from 'react'

export default function EmptyState({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="card flex flex-col items-center justify-center gap-4 p-10 text-center">
      <div className="text-lg font-semibold">{title}</div>
      <p className="max-w-md text-sm text-[color:var(--muted)]">{description}</p>
      {action}
    </div>
  )
}
