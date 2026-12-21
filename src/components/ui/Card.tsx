import { cn } from '@/lib/cn'

export function Card({ className, ...props }: React.ComponentProps<'section'>) {
  return <section className={cn('rounded-xl border border-border bg-card p-4 md:p-6', className)} {...props} />
}

export function CardHeader({ title, count, action, className }: { title: React.ReactNode; count?: number; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('mb-4 flex items-center justify-between gap-3', className)}>
      <h2 className="text-lg font-medium text-ink">
        {title}{count !== undefined && <span className="ml-1.5 text-ink-3 tabular">{count}</span>}
      </h2>
      {action}
    </div>
  )
}
