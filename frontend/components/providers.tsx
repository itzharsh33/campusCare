'use client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { ConversationProvider } from '@/components/conversation'
import { PreviewProvider } from '@/components/shared'
export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false, staleTime: 20_000, refetchOnWindowFocus: false } },
      }),
  )
  return (
    <QueryClientProvider client={client}>
      <ConversationProvider>
        <PreviewProvider>{children}</PreviewProvider>
      </ConversationProvider>
    </QueryClientProvider>
  )
}
