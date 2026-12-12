'use client'
import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  ClipboardCheck,
  Database,
  Files,
  LayoutGrid,
  LogOut,
  MapPinned,
  Menu,
  Settings,
  Sparkles,
  Building2,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import type { User } from '@/lib/types'
import { Brand, LoadError, PageHeading } from './shared'
import { Overview, ResourceLibrary, ResourceDetail, Contacts } from './student'
import { Assistant, Sources } from './assistant'
import { Eligibility, Plans } from './plans'
import { Admin } from './admin'
import { Button } from './ui/button'

const studentNav = [
  {
    title: 'WORKSPACE',
    links: [
      { path: '/overview', label: 'Overview', icon: LayoutGrid },
      { path: '/assistant', label: 'AI Support Assistant', icon: Sparkles },
      { path: '/resources', label: 'Support Resources', icon: BookOpen },
      { path: '/sources', label: 'My Sources', icon: Files },
    ],
  },
  {
    title: 'MY SUPPORT',
    links: [
      { path: '/plans', label: 'My Support Plan', icon: MapPinned },
      { path: '/eligibility', label: 'Eligibility Checker', icon: ClipboardCheck },
      { path: '/contacts', label: 'Help & Contacts', icon: CircleHelp },
    ],
  },
  { title: 'ACCOUNT', links: [{ path: '/account', label: 'Account Settings', icon: Settings }] },
]
const adminNav = [
  {
    title: 'ADMINISTRATION',
    links: [
      { path: '/admin', label: 'Overview', icon: LayoutGrid },
      { path: '/admin/documents', label: 'University Knowledge Base', icon: Database },
      { path: '/admin/resources', label: 'Support Resources', icon: BookOpen },
      { path: '/admin/departments', label: 'Departments', icon: Building2 },
      { path: '/admin/eligibility', label: 'Eligibility Schemes', icon: ClipboardCheck },
    ],
  },
]
export function Shell({
  user,
  route,
  sub,
  children,
}: {
  user: User
  route: string
  sub?: string
  children: ReactNode
}) {
  const [menu, setMenu] = useState(false)
  const [profile, setProfile] = useState(false)
  const [failure, setFailure] = useState<unknown>(null)
  const admin = user.role === 'ADMIN'
  const links = admin ? adminNav : studentNav
  const current = route === 'admin' && sub ? `/admin/${sub}` : `/${route}`
  const currentLabel =
    links.flatMap((group) => group.links).find((link) => link.path === current)?.label || 'Overview'
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
  async function signOut() {
    try {
      await api('/auth/logout', { method: 'POST' })
      window.location.assign('/login')
    } catch (error) {
      setFailure(error)
    }
  }
  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      {menu && (
        <button
          type="button"
          className="sidebar-overlay"
          aria-label="Close navigation"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={`sidebar ${menu ? 'sidebar-open' : ''}`} id="portal-navigation">
        <Link
          href={admin ? '/admin' : '/overview'}
          className="sidebar-brand"
          onClick={() => setMenu(false)}
          aria-label="CampusCare overview"
        >
          <Brand />
        </Link>
        <button
          type="button"
          className="icon-control mobile-close"
          aria-label="Close navigation"
          onClick={() => setMenu(false)}
        >
          <X size={20} />
        </button>
        <div className="campus-selector">
          <span className="campus-icon">
            <Building2 size={16} strokeWidth={1.7} />
          </span>
          <span>
            <strong>Northbridge University</strong>
            <small>{admin ? 'Admin workspace' : 'Student workspace'}</small>
          </span>
        </div>
        <nav aria-label="Portal navigation">
          {links.map((group) => (
            <div className="nav-group" key={group.title}>
              <p>{group.title}</p>
              {group.links.map(({ path, label, icon: Icon }) => (
                <Link
                  key={path}
                  href={path}
                  onClick={() => setMenu(false)}
                  className={`nav-link ${path === current ? 'active' : ''}`}
                  aria-current={path === current ? 'page' : undefined}
                >
                  <Icon size={18} strokeWidth={1.8} />
                  <span>{label}</span>
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          {!admin && (
            <Link href="/contacts" className="sidebar-help" onClick={() => setMenu(false)}>
              <CircleHelp size={17} />
              <span>
                <strong>Here to help</strong>
                <small>Find campus contacts</small>
              </span>
              <ArrowUpRight size={15} />
            </Link>
          )}
          <button type="button" className="nav-link logout" onClick={signOut}>
            <LogOut size={17} /> Sign out
          </button>
        </div>
      </aside>
      <div className="shell-body">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              type="button"
              className="icon-control mobile-menu"
              aria-label="Open navigation"
              aria-expanded={menu}
              aria-controls="portal-navigation"
              onClick={() => setMenu(!menu)}
            >
              <Menu size={22} />
            </button>
            <span>{admin ? 'Administration' : 'Workspace'}</span>
            <ChevronRight size={14} />
            <strong>{currentLabel}</strong>
          </div>
          <div className="topbar-actions">
            {!admin && (
              <Link href="/contacts" className="topbar-help">
                <CircleHelp size={17} />
                <span>Get help</span>
              </Link>
            )}
            <div className="profile-wrap">
              <button
                type="button"
                className="profile-control"
                aria-expanded={profile}
                aria-label="Account menu"
                onClick={() => setProfile(!profile)}
              >
                <span className="avatar">{initials}</span>
                <span className="profile-name">
                  <strong>{user.name}</strong>
                  <small>{admin ? 'Administrator' : 'Student'}</small>
                </span>
                <ChevronDown size={14} />
              </button>
              {profile && (
                <div className="profile-menu">
                  {!admin && (
                    <Link onClick={() => setProfile(false)} href="/account">
                      <Settings size={15} /> Account settings
                    </Link>
                  )}
                  <button type="button" onClick={signOut}>
                    <LogOut size={15} /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main id="main" className="main-content">
          {failure !== null ? <LoadError error={failure} retry={signOut} /> : null}
          {children}
        </main>
      </div>
    </div>
  )
}
export function PortalPage({ user, route, sub }: { user: User; route: string; sub?: string }) {
  switch (route) {
    case 'overview':
      return <Overview user={user} />
    case 'assistant':
      return <Assistant />
    case 'resources':
      return sub ? <ResourceDetail id={sub} /> : <ResourceLibrary />
    case 'sources':
      return <Sources />
    case 'plans':
      return <Plans id={sub} />
    case 'eligibility':
      return <Eligibility id={sub} />
    case 'contacts':
      return <Contacts />
    case 'admin':
      return <Admin tab={sub} />
    default:
      return (
        <>
          <PageHeading
            title="Account Settings"
            description="View the campus account you use to access CampusCare."
          />
          <section className="panel padded account-panel">
            <dl>
              <dt>Name</dt>
              <dd>{user.name}</dd>
              <dt>Email address</dt>
              <dd>{user.email}</dd>
              <dt>Account role</dt>
              <dd>Student</dd>
            </dl>
            <Button
              variant="secondary"
              onClick={async () => {
                await api('/auth/logout', { method: 'POST' })
                window.location.assign('/login')
              }}
            >
              Sign out
            </Button>
          </section>
        </>
      )
  }
}
