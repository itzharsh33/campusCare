import { notFound, redirect } from 'next/navigation'
import { Shell, PortalPage } from '@/components/shell'
import { getSession } from '@/lib/session'

const student = new Set([
  'overview',
  'assistant',
  'resources',
  'sources',
  'plans',
  'eligibility',
  'contacts',
  'account',
])
const admin = new Set(['documents', 'resources', 'departments', 'eligibility'])
const details = new Set(['resources', 'plans', 'eligibility'])
export default async function Page({ params }: { params: Promise<{ portal: string[] }> }) {
  const { portal } = await params
  const [route, sub, extra] = portal
  if (
    !route ||
    extra ||
    (route === 'admin' ? sub && !admin.has(sub) : !student.has(route) || (sub && !details.has(route)))
  )
    notFound()
  const user = await getSession()
  if (!user) redirect('/login')
  if (route === 'admin' && user.role !== 'ADMIN') redirect('/overview')
  if (route !== 'admin' && user.role === 'ADMIN') redirect('/admin')
  return (
    <Shell user={user} route={route} sub={sub}>
      <PortalPage user={user} route={route} sub={sub} />
    </Shell>
  )
}
