import type { Metadata } from 'next'
import '@fontsource-variable/inter'
import './globals.css'
import { Providers } from '@/components/providers'
export const metadata: Metadata = {
  title: 'CampusCare | Student Support',
  description: 'A student support portal for Northbridge University.',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
