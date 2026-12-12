'use client'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'

export function Modal({
  title,
  description,
  children,
  close,
  drawer = false,
}: {
  title: string
  description?: string
  children: ReactNode
  close: () => void
  drawer?: boolean
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Content
          className={drawer ? 'modal-panel drawer' : 'modal-panel'}
          {...(!description ? { 'aria-describedby': undefined } : {})}
        >
          <div className="modal-top">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close className="icon-control" aria-label="Close dialog">
              <X size={19} />
            </Dialog.Close>
          </div>
          {description && <Dialog.Description className="muted">{description}</Dialog.Description>}
          <div className="modal-body">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
