import { Slot } from '@radix-ui/react-slot'
import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'
export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & {
    asChild?: boolean
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
    size?: 'normal' | 'small' | 'icon'
  }
>(({ asChild, variant = 'primary', size = 'normal', className, type = 'button', ...props }, ref) => {
  const Component = asChild ? Slot : 'button'
  return (
    <Component
      ref={ref}
      type={asChild ? undefined : type}
      className={cn('button', `button-${variant}`, `button-${size}`, className)}
      {...props}
    />
  )
})
Button.displayName = 'Button'
