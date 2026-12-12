'use client'

import {
  createContext,
  useContext,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'
import type { Answer } from '@/lib/types'

export type Turn = { question: string; response: Answer; selectedIds?: string[] }
type ConversationDraft = { question: string; submit: boolean } | null
const ConversationContext = createContext<{
  turns: Turn[]
  setTurns: Dispatch<SetStateAction<Turn[]>>
  draft: ConversationDraft
  setDraft: Dispatch<SetStateAction<ConversationDraft>>
} | null>(null)

export function ConversationProvider({ children }: { children: ReactNode }) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState<ConversationDraft>(null)
  return (
    <ConversationContext.Provider value={{ turns, setTurns, draft, setDraft }}>
      {children}
    </ConversationContext.Provider>
  )
}

export function useConversation() {
  const context = useContext(ConversationContext)
  if (!context) throw new Error('ConversationProvider is required.')
  return context
}
