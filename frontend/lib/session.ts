import { cookies } from 'next/headers'
import type { User } from './types'
export async function getSession(): Promise<User | null> {
  const incoming = await cookies()
  const session = incoming.get('campuscare_session')
  if (!session) return null
  const base = process.env.BACKEND_API_URL || 'http://127.0.0.1:4000'
  try {
    const response = await fetch(`${base}/api/auth/me`, {
      headers: { cookie: `${session.name}=${session.value}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    return response.ok ? (await response.json()).data : null
  } catch {
    return null
  }
}
