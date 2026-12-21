import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'
import { LoaderCircle } from 'lucide-react'
import { cn } from '@/lib/cn'

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition-[color,background-color,border-color,transform] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-accent text-white hover:bg-accent-dark',
        secondary: 'border border-border bg-card text-ink hover:bg-card-hover',
        ghost: 'text-ink-2 hover:bg-card-hover hover:text-ink',
        link: 'text-accent hover:text-accent-dark',
        danger: 'border border-s-confirm-text/40 text-s-confirm-text hover:bg-s-confirm-bg',
        success: 'bg-s-paid-bg text-s-paid-text hover:brightness-95',
      },
      size: {
        sm: 'h-8 px-3 text-sm',
        md: 'h-10 px-4 text-sm',
        lg: 'h-12 px-5 text-base',
        icon: 'size-8',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
)

type ButtonProps = React.ComponentProps<'button'> & VariantProps<typeof buttonVariants> & {
  /** Renders the child element (e.g. a Link) with button styles. */
  asChild?: boolean
  pending?: boolean
}

export function Button({ className, variant, size, asChild, pending, disabled, children, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : 'button'
  return (
    <Comp
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      {...(asChild ? {} : { type: props.type ?? 'button' })}
      {...props}
    >
      {asChild ? children : <>{pending && <LoaderCircle className="animate-spin" />}{children}</>}
    </Comp>
  )
}
