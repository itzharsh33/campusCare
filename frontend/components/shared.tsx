'use client'
import Link from 'next/link'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Accessibility,
  AlertCircle,
  ArrowRight,
  BookOpen,
  CircleHelp,
  ExternalLink,
  FileText,
  GraduationCap,
  Heart,
  Home,
  ShieldCheck,
  UsersRound,
  Wallet,
} from 'lucide-react'
import { api } from '@/lib/api'
import type { Citation } from '@/lib/types'
import { Modal } from './ui/dialog'
import { Button } from './ui/button'

export const categoryMap = {
  academic: {
    title: 'Academic Support',
    short: 'Academic',
    description: 'Study skills, mentoring and exams',
    icon: GraduationCap,
  },
  wellbeing: {
    title: 'Mental Wellbeing',
    short: 'Wellbeing',
    description: 'Counselling and emotional support',
    icon: Heart,
  },
  financial: {
    title: 'Financial Support',
    short: 'Financial',
    description: 'Fees, funding and scholarships',
    icon: Wallet,
  },
  accommodation: {
    title: 'Accommodation',
    short: 'Accommodation',
    description: 'Campus housing and residence life',
    icon: Home,
  },
  social: {
    title: 'Social Support',
    short: 'Social',
    description: 'Peer connections and student life',
    icon: UsersRound,
  },
  accessibility: {
    title: 'Accessibility Support',
    short: 'Accessibility',
    description: 'Accommodations and access to learning',
    icon: Accessibility,
  },
}
export const categories = Object.keys(categoryMap) as (keyof typeof categoryMap)[]
export function getCategory(category: string) {
  return categoryMap[category as keyof typeof categoryMap] || categoryMap.academic
}
export function Brand({ light = false }: { light?: boolean }) {
  return (
    <div className={`brand ${light ? 'brand-light' : ''}`}>
      <span className="brand-icon">
        <GraduationCap size={23} strokeWidth={1.8} />
      </span>
      <span>
        <strong>
          CampusCare<span className="brand-period">.</span>
        </strong>
        <small>STUDENT SUPPORT PORTAL</small>
      </span>
    </div>
  )
}
export function PageHeading({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  )
}
export function CategoryIcon({ category, size = 20 }: { category: string; size?: number }) {
  const Icon = getCategory(category).icon
  return (
    <span className={`category-icon tone-${category}`}>
      <Icon size={size} strokeWidth={1.8} />
    </span>
  )
}
export function CategoryTag({ category }: { category: string }) {
  return <span className={`category-tag tone-${category}`}>{getCategory(category).short}</span>
}
export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="stack skeleton-stack" aria-label="Loading" role="status">
      {Array.from({ length: lines }, (_, index) => (
        <div className="skeleton" key={index} />
      ))}
    </div>
  )
}
export function LoadError({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="notice danger" role="alert">
      <AlertCircle size={18} />
      <div>
        <p>{error instanceof Error ? error.message : 'Something went wrong. Try again.'}</p>
        {retry && (
          <Button onClick={retry} size="small" variant="secondary">
            Try again
          </Button>
        )}
      </div>
    </div>
  )
}
export function Empty({
  title,
  detail,
  action,
  icon: Icon = FileText,
}: {
  title: string
  detail: string
  action?: ReactNode
  icon?: typeof FileText
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon size={23} strokeWidth={1.7} />
      </div>
      <h3>{title}</h3>
      <p>{detail}</p>
      {action}
    </div>
  )
}
export function HelpBanner({ urgent = false }: { urgent?: boolean }) {
  return (
    <div className={`help-banner ${urgent ? 'urgent' : ''}`}>
      <span className="help-icon">
        <CircleHelp size={22} strokeWidth={1.8} />
      </span>
      <div>
        <h3>{urgent ? 'Get immediate help' : 'Prefer to speak with someone?'}</h3>
        <p>
          {urgent
            ? 'In immediate danger, contact your local emergency services. For campus support, see the Wellbeing & Counselling listing.'
            : 'Find the right campus team and see how to get in touch.'}
        </p>
      </div>
      <Button asChild variant="secondary" size="small">
        <Link href="/contacts">
          {urgent ? 'View support contacts' : 'Help & Contacts'} <ArrowRight size={15} />
        </Link>
      </Button>
    </div>
  )
}
const PreviewContext = createContext<
  (citation: Pick<Citation, 'documentId' | 'documentTitle'> & Partial<Citation>) => void
>(() => {})
export const usePreview = () => useContext(PreviewContext)
export function PreviewProvider({ children }: { children: ReactNode }) {
  const [source, setSource] = useState<
    (Pick<Citation, 'documentId' | 'documentTitle'> & Partial<Citation>) | null
  >(null)
  return (
    <PreviewContext.Provider value={setSource}>
      {children}
      {source && <Preview source={source} close={() => setSource(null)} />}
    </PreviewContext.Provider>
  )
}
function Preview({
  source,
  close,
}: {
  source: Pick<Citation, 'documentId' | 'documentTitle'> & Partial<Citation>
  close: () => void
}) {
  const preview = useQuery({
    queryKey: ['preview', source.documentId],
    queryFn: () => api<{ url: string }>(`/documents/${source.documentId}/preview`),
    staleTime: 0,
    gcTime: 0,
  })
  return (
    <Modal
      title="Source preview"
      description="Review the cited passage and open the original document."
      close={close}
      drawer
    >
      <div className="preview-heading">
        <span className="empty-icon">
          <FileText size={22} />
        </span>
        <h3>{source.documentTitle}</h3>
      </div>
      {(source.pageNumber || source.sectionHeading) && (
        <p className="muted">
          {[source.pageNumber ? `Page ${source.pageNumber}` : '', source.sectionHeading]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      {source.excerpt && <blockquote className="citation-excerpt">{source.excerpt}</blockquote>}
      {preview.isPending && <Skeleton lines={1} />}
      {preview.error && <LoadError error={preview.error} retry={() => preview.refetch()} />}
      {preview.data && (
        <Button asChild>
          <a href={preview.data.url} target="_blank" rel="noreferrer">
            Open original document <ExternalLink size={15} />
          </a>
        </Button>
      )}
    </Modal>
  )
}
export function Citations({ items }: { items: Citation[] }) {
  const preview = usePreview()
  if (!items.length) return null
  return (
    <div className="citation-list">
      <h4>
        <BookOpen size={15} /> Sources
      </h4>
      {items.map((item) => (
        <button
          type="button"
          key={item.sourceId}
          onClick={() => preview(item)}
          className="citation"
          title={item.documentTitle}
        >
          <span>{item.sourceId}</span>
          {item.documentTitle}
          {item.pageNumber ? ` · p. ${item.pageNumber}` : ''}
          <ArrowRight size={14} />
        </button>
      ))}
    </div>
  )
}
export function FictionalNotice() {
  return (
    <span className="fictional-notice">
      <ShieldCheck size={15} /> Fictional university demonstration
    </span>
  )
}
