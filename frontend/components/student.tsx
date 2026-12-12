'use client'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  Clock3,
  ExternalLink,
  FileText,
  FolderOpen,
  Mail,
  MapPin,
  MapPinned,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { api } from '@/lib/api'
import type { Department, Plan, Resource, User } from '@/lib/types'
import {
  categories,
  getCategory,
  CategoryIcon,
  CategoryTag,
  Empty,
  FictionalNotice,
  HelpBanner,
  LoadError,
  PageHeading,
  Skeleton,
  usePreview,
} from './shared'
import { Button } from './ui/button'
import { useConversation } from './conversation'

const suggestions = [
  'I need help paying my fees',
  'I’m struggling with my studies',
  'Where can I find counselling?',
]
export function Overview({ user }: { user: User }) {
  const router = useRouter()
  const [prompt, setPrompt] = useState('')
  const { setDraft } = useConversation()
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => api<Plan[]>('/plans') })
  const resources = useQuery({ queryKey: ['resources'], queryFn: () => api<Resource[]>('/resources') })
  function openAssistant(question: string, submit = false) {
    if (question.trim().length < 3) return
    setDraft({ question: question.trim(), submit })
    router.push('/assistant')
  }
  const featured = ['emergency-aid', 'academic-mentoring', 'counselling']
    .map((id) => resources.data?.find((item) => item.id === id))
    .filter((item): item is Resource => Boolean(item))
  const quickLinks = featured.length ? featured : resources.data?.slice(0, 3) || []
  return (
    <div className="overview">
      <div className="welcome-row">
        <div>
          <p className="eyebrow welcome-label">
            <span className="status-dot" /> STUDENT SUPPORT HUB
          </p>
          <h1>How can we support you today?</h1>
          <p>Welcome, {user.name.split(' ')[0]}. Find the services, people and information you need.</p>
        </div>
        <FictionalNotice />
      </div>
      <section className="assistant-hero" aria-labelledby="hero-title">
        <div className="hero-grid" aria-hidden="true" />
        <div className="hero-content">
          <div className="hero-label">
            <Sparkles size={16} /> AI SUPPORT ASSISTANT
          </div>
          <h2 id="hero-title">Tell us what’s on your mind.</h2>
          <p>
            Describe your situation in your own words. Get guidance grounded in university policies and
            support resources.
          </p>
          <form
            className="hero-search"
            onSubmit={(event) => {
              event.preventDefault()
              openAssistant(prompt, true)
            }}
          >
            <Search size={20} aria-hidden="true" />
            <input
              aria-label="Describe your support needs"
              maxLength={2500}
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="For example, I’m having trouble paying my semester fees…"
            />
            <Button type="submit" disabled={prompt.trim().length < 3}>
              Ask CampusCare <ArrowRight size={17} />
            </Button>
          </form>
          <div className="hero-suggestions">
            <span>Try asking</span>
            {suggestions.map((question) => (
              <button type="button" key={question} onClick={() => openAssistant(question)}>
                {question}
                <ArrowUpRight size={12} />
              </button>
            ))}
          </div>
        </div>
      </section>
      <section className="overview-section">
        <div className="section-heading">
          <div>
            <h2>Explore support by category</h2>
            <p>Find university services by the kind of help you need.</p>
          </div>
          <Link className="text-link" href="/resources">
            View all resources <ArrowRight size={16} />
          </Link>
        </div>
        <div className="category-grid">
          {categories.map((category) => {
            const item = getCategory(category)
            return (
              <Link className="category-card" href={`/resources?category=${category}`} key={category}>
                <CategoryIcon category={category} />
                <span>
                  <strong>{item.title}</strong>
                  <small>{item.description}</small>
                </span>
                <ChevronRight size={18} className="category-chevron" />
              </Link>
            )
          })}
        </div>
      </section>
      <div className="overview-bottom">
        <section className="panel overview-panel">
          <div className="section-heading">
            <div>
              <h2>My support plan</h2>
              <p>Pick up where you left off.</p>
            </div>
            <Link className="text-link" href="/plans">
              View plans <ArrowRight size={15} />
            </Link>
          </div>
          {plans.isPending ? (
            <Skeleton lines={2} />
          ) : plans.error ? (
            <LoadError error={plans.error} retry={() => plans.refetch()} />
          ) : plans.data?.length ? (
            plans.data.slice(0, 2).map((plan) => (
              <Link className="list-link" key={plan.id} href={`/plans/${plan.id}`}>
                <MapPinned size={19} />
                <span>
                  <strong>{plan.title}</strong>
                  <small>
                    {plan.steps.filter((step) => step.isCompleted).length} of {plan.steps.length} steps
                    complete
                  </small>
                </span>
                <ChevronRight size={16} />
              </Link>
            ))
          ) : (
            <div className="mini-empty">
              <span className="empty-icon">
                <MapPinned size={21} />
              </span>
              <div>
                <strong>No saved plans yet</strong>
                <p>Use the assistant to turn guidance into a checklist you can follow.</p>
              </div>
            </div>
          )}
        </section>
        <section className="panel overview-panel">
          <div className="section-heading">
            <div>
              <h2>Common starting points</h2>
              <p>Explore support for fees, studies and wellbeing.</p>
            </div>
            <BookOpen size={19} className="muted" />
          </div>
          {resources.isPending ? (
            <Skeleton lines={2} />
          ) : resources.error ? (
            <LoadError error={resources.error} retry={() => resources.refetch()} />
          ) : !quickLinks.length ? (
            <p className="muted">There are no published resources yet.</p>
          ) : (
            quickLinks.map((resource) => (
              <Link className="list-link" key={resource.id} href={`/resources/${resource.id}`}>
                <CategoryIcon category={resource.category} size={16} />
                <span>
                  <strong>{resource.title}</strong>
                  <small>{resource.department.name}</small>
                </span>
                <ArrowUpRight size={16} />
              </Link>
            ))
          )}
        </section>
      </div>
      <div className="overview-bottom fast-links">
        <HelpBanner />
        <Link className="panel my-sources-link" href="/sources">
          <span className="help-icon">
            <FolderOpen size={22} />
          </span>
          <span>
            <strong>My Sources</strong>
            <small>Ask questions about your own notes and documents.</small>
          </span>
          <ArrowRight size={19} />
        </Link>
      </div>
    </div>
  )
}
export function ResourceLibrary() {
  const router = useRouter()
  const search = useSearchParams()
  const category = search.get('category') || ''
  const [keyword, setKeyword] = useState(search.get('q') || '')
  const q = search.get('q') || ''
  const result = useQuery({
    queryKey: ['resources', category, q],
    queryFn: () =>
      api<Resource[]>(
        `/resources?${new URLSearchParams({ ...(category ? { category } : {}), ...(q ? { q } : {}) })}`,
      ),
  })
  function update(nextCategory: string, term: string) {
    router.replace(
      '/resources' +
        (nextCategory || term
          ? '?' +
            new URLSearchParams({
              ...(nextCategory ? { category: nextCategory } : {}),
              ...(term ? { q: term } : {}),
            }).toString()
          : ''),
    )
  }
  return (
    <>
      <PageHeading
        title="Support Resources"
        description="Explore university services, published policies and practical guidance."
      />
      <div className="panel padded resource-filters">
        <form
          className="search-row"
          onSubmit={(event) => {
            event.preventDefault()
            update(category, keyword.trim())
          }}
        >
          <Search size={19} />
          <input
            aria-label="Search support resources"
            placeholder="Search resources or departments…"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
          <Button type="submit" size="small">
            Search
          </Button>
        </form>
        <div className="filter-bar" aria-label="Filter by support category">
          {['', ...categories].map((item) => (
            <button
              className={`filter ${category === item ? 'selected' : ''}`}
              type="button"
              aria-pressed={category === item}
              onClick={() => update(item, keyword.trim())}
              key={item}
            >
              {item ? getCategory(item).short : 'All resources'}
            </button>
          ))}
        </div>
      </div>
      {result.isPending ? (
        <Skeleton />
      ) : result.error ? (
        <LoadError error={result.error} retry={() => result.refetch()} />
      ) : !result.data?.length ? (
        <Empty
          title="No resources found"
          detail="Try a broader search or choose a different category."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setKeyword('')
                update('', '')
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <>
          <p className="result-count">
            {result.data.length} {result.data.length === 1 ? 'resource' : 'resources'}
          </p>
          <div className="resources-grid">
            {result.data.map((item) => (
              <ResourceCard key={item.id} resource={item} />
            ))}
          </div>
        </>
      )}
    </>
  )
}
export function ResourceCard({ resource }: { resource: Resource }) {
  return (
    <Link href={`/resources/${resource.id}`} className="panel resource-card">
      <div className="resource-card-top">
        <CategoryIcon category={resource.category} />
        <CategoryTag category={resource.category} />
      </div>
      <h2>{resource.title}</h2>
      <p>{resource.description}</p>
      <div className="card-footer">
        <span>{resource.department.name}</span>
        <ArrowRight size={18} />
      </div>
    </Link>
  )
}
export function ResourceDetail({ id }: { id: string }) {
  const preview = usePreview()
  const result = useQuery({
    queryKey: ['resource', id],
    queryFn: () => api<Resource>(`/resources/${id}`),
  })
  const related = useQuery({
    queryKey: ['resources', result.data?.category],
    enabled: !!result.data,
    queryFn: () => api<Resource[]>(`/resources?category=${result.data!.category}`),
  })
  if (result.isPending) return <Skeleton />
  if (result.error || !result.data)
    return (
      <>
        <Link className="back-link" href="/resources">
          <ArrowLeft size={16} /> All resources
        </Link>
        <LoadError error={result.error} />
      </>
    )
  const item = result.data
  return (
    <>
      <Link className="back-link" href="/resources">
        <ArrowLeft size={16} /> All resources
      </Link>
      <PageHeading
        title={item.title}
        description={item.description}
        action={<CategoryTag category={item.category} />}
      />
      <div className="detail-layout">
        <div className="stack">
          <section className="panel padded detail-section">
            <h2>Who can access this support?</h2>
            <p>{item.eligibility}</p>
            {item.schemes.map((scheme) => (
              <Button asChild variant="secondary" key={scheme.id}>
                <Link href={`/eligibility/${scheme.id}`}>
                  Check eligibility <ArrowRight size={16} />
                </Link>
              </Button>
            ))}
          </section>
          <section className="panel padded detail-section">
            <h2>How to apply</h2>
            <ol className="steps-list">
              {item.applicationProcedure.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ol>
            <h3>Required documents</h3>
            {item.requiredDocuments.length ? (
              <ul className="bullet-list">
                {item.requiredDocuments.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            ) : (
              <p>No documents are needed for the initial enquiry.</p>
            )}
          </section>
          <section className="panel padded detail-section">
            <h2>Related resources</h2>
            {related.data
              ?.filter((other) => other.id !== id)
              .slice(0, 3)
              .map((other) => (
                <Link key={other.id} className="list-link" href={`/resources/${other.id}`}>
                  <BookOpen size={18} />
                  <span>
                    <strong>{other.title}</strong>
                  </span>
                  <ArrowRight size={16} />
                </Link>
              ))}
            {related.data?.length === 1 && (
              <p className="muted">No additional resources in this category.</p>
            )}
          </section>
        </div>
        <div className="stack">
          <section className="panel padded detail-section">
            <h2>Contact department</h2>
            <DepartmentInfo department={item.department} />
          </section>
          <section className="panel padded detail-section">
            <h2>
              <ShieldCheck size={20} /> Policy references
            </h2>
            {item.documents.length ? (
              item.documents.map(({ document }) => (
                <button
                  type="button"
                  key={document.id}
                  className="list-link"
                  onClick={() => preview({ documentId: document.id, documentTitle: document.title })}
                >
                  <FileText size={18} />
                  <span>
                    <strong>{document.title}</strong>
                  </span>
                  <ExternalLink size={15} />
                </button>
              ))
            ) : (
              <p className="muted">No published policy is linked to this service.</p>
            )}
          </section>
        </div>
      </div>
    </>
  )
}
function DepartmentInfo({ department }: { department: Department }) {
  return (
    <div className="department-info">
      <strong>{department.name}</strong>
      <a href={`mailto:${department.email}`}>
        <Mail size={16} />
        {department.email}
      </a>
      <span>
        <MapPin size={16} />
        {department.location}
      </span>
      <span>
        <Clock3 size={16} />
        {department.workingHours}
      </span>
      {department.phone && (
        <a href={`tel:${department.phone.replace(/[^\d+]/g, '')}`}>{department.phone}</a>
      )}
    </div>
  )
}
export function Contacts() {
  const result = useQuery({
    queryKey: ['departments'],
    queryFn: () => api<Department[]>('/departments'),
  })
  return (
    <>
      <PageHeading
        title="Help & Contacts"
        description="Find the campus team that can help with your question."
      />
      <div className="notice calm">
        <ShieldCheck size={20} />
        <div>
          <strong>Need urgent help?</strong>
          <p>
            If you’re in immediate danger, contact your local emergency services. Campus contacts below
            are fictional examples for this demonstration.
          </p>
        </div>
      </div>
      {result.isPending ? (
        <Skeleton />
      ) : result.error ? (
        <LoadError error={result.error} retry={() => result.refetch()} />
      ) : result.data?.length ? (
        <div className="resources-grid contacts-grid">
          {result.data.map((department) => (
            <section className="panel padded detail-section" key={department.id}>
              <h2>{department.name}</h2>
              <p>{department.description}</p>
              <DepartmentInfo department={department} />
            </section>
          ))}
        </div>
      ) : (
        <Empty
          title="No departments are listed"
          detail="For immediate danger, contact your local emergency services."
        />
      )}
    </>
  )
}
