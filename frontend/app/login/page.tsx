import { redirect } from 'next/navigation'
import { getSession } from '@/lib/session'
import { Login } from '@/components/login'
export default async function LoginPage() {
  const user = await getSession()
  if (user) redirect(user.role === 'ADMIN' ? '/admin' : '/overview')
  return <Login demo={process.env.CAMPUSCARE_PREVIEW === '1'} />
}
