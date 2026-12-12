'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  ChevronRight,
  Eye,
  FilePlus2,
  FileText,
  FolderOpen,
  LockKeyhole,
  MapPinned,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react'
import { api, upload } from '@/lib/api'
import type { Answer, Draft, Source } from '@/lib/types'
import {
  categories,
  getCategory,
  CategoryTag,
  Citations,
  Empty,
  HelpBanner,
  LoadError,
  PageHeading,
  Skeleton,
  usePreview,
} from './shared'
import { Button } from './ui/button'
import { Modal } from './ui/dialog'
import { PlanContent } from './plans'
import { useConversation, type Turn } from './conversation'

const starters = [
  {
    title: 'Paying my semester fees',
    question: 'What options do I have if I cannot pay my semester fees on time?',
    icon: BookOpen,
  },
  {
    title: 'Getting back on track',
    question: 'I’m falling behind in my classes. What academic support is available?',
    icon: MapPinned,
  },
  {
    title: 'Finding someone to talk to',
    question: 'How do I request student counselling?',
    icon: ShieldCheck,
  },
]
function Chat({ personal = false, ids = [] }: { personal?: boolean; ids?: string[] }) {
  const router = useRouter()
  const client = useQueryClient()
  const conversation = useConversation()
  const { draft, setDraft } = conversation
  const [question, setQuestion] = useState(personal ? '' : draft?.question || '')
  const [personalTurns, setPersonalTurns] = useState<Turn[]>([])
  const turns = personal ? personalTurns : conversation.turns
  const setTurns = personal ? setPersonalTurns : conversation.setTurns
  const handledDraft = useRef<typeof draft>(null)
  const [corrections, setCorrections] = useState<string[] | null>(null)
  const [activeQuestion, setActiveQuestion] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const latest = useRef<HTMLDivElement>(null)
  const history = turns
    .filter(
      (turn) =>
        !personal || [...(turn.selectedIds || [])].sort().join(',') === [...ids].sort().join(','),
    )
    .slice(-4)
    .map((turn) => ({ question: turn.question, answer: turn.response.answer }))
  const message = useMutation({
    mutationFn: ({ value, selected }: { value: string; selected?: string[] }) =>
      api<Answer>(personal ? '/sources/query' : '/assistant/chat', {
        method: 'POST',
        body: {
          question: value,
          history,
          ...(personal ? { documentIds: ids } : {}),
          ...(selected?.length ? { categories: selected } : {}),
        },
      }),
    onSuccess: (response, { value }) => {
      setTurns((previous) => [
        ...previous,
        { question: value, response, selectedIds: personal ? ids : undefined },
      ])
      setActiveQuestion('')
      setQuestion((current) => (current === value ? '' : current))
      setCorrections(null)
    },
  })
  const plan = useMutation({
    mutationFn: ({ value, selected }: { value: string; selected?: string[] }) =>
      api<Draft>('/plans/generate', { method: 'POST', body: { question: value, categories: selected } }),
  })
  const save = useMutation({
    mutationFn: (token: string) => api<{ id: string }>('/plans', { method: 'POST', body: { token } }),
    onSuccess: (record) => {
      client.invalidateQueries({ queryKey: ['plans'] })
      router.push(`/plans/${record.id}`)
    },
  })
  const submitQuestion = message.mutate
  useEffect(() => {
    if (personal || !draft || handledDraft.current === draft) return
    handledDraft.current = draft
    setQuestion(draft.question)
    setDraft(null)
    if (draft.submit) {
      setActiveQuestion(draft.question)
      submitQuestion({ value: draft.question })
    } else {
      input.current?.focus()
    }
  }, [personal, draft, setDraft, submitQuestion])
  useEffect(() => {
    if (turns.length) latest.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [turns.length])
  function send(value: string, selected?: string[]) {
    if (value.trim().length < 3 || message.isPending || (personal && !ids.length)) return
    setActiveQuestion(value.trim())
    message.mutate({ value: value.trim(), selected })
  }
  return (
    <div className="chat-shell panel">
      <div className="chat-top">
        <span className="assistant-avatar">
          {personal ? <BookOpen size={19} /> : <Sparkles size={19} />}
        </span>
        <span>
          <strong>{personal ? 'Source conversation' : 'CampusCare Assistant'}</strong>
          <small>
            {personal
              ? ids.length
                ? `${ids.length} indexed ${ids.length === 1 ? 'source' : 'sources'} selected`
                : 'Select an indexed source to get started'
              : 'University knowledge base'}
          </small>
        </span>
        {turns.length > 0 && (
          <Button
            variant="ghost"
            size="small"
            className="chat-reset"
            onClick={() => {
              setTurns([])
              setQuestion('')
              setActiveQuestion('')
              message.reset()
              setCorrections(null)
            }}
            disabled={message.isPending}
          >
            <RotateCcw size={15} /> New chat
          </Button>
        )}
      </div>
      <div className="chat-history">
        {!turns.length && !activeQuestion && (
          <div className="chat-welcome">
            <span className="empty-icon">
              {personal ? <FolderOpen size={25} /> : <Sparkles size={25} />}
            </span>
            <h2>{personal ? 'Ask about your sources' : 'What would you like help with?'}</h2>
            <p>
              {personal
                ? 'Select an indexed document and ask a specific question. Answers include excerpts from your documents.'
                : 'Tell us what’s going on or ask about a university service. You can describe more than one concern.'}
            </p>
            {!personal && (
              <div className="starter-grid">
                {starters.map(({ title, question: starter, icon: Icon }) => (
                  <button
                    type="button"
                    key={title}
                    onClick={() => {
                      setQuestion(starter)
                      input.current?.focus()
                    }}
                  >
                    <Icon size={18} />
                    <span>{title}</span>
                    <ChevronRight size={15} />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {turns.map(({ question: asked, response }, index) => (
          <div className="chat-turn" key={index}>
            <div className="student-bubble">{asked}</div>
            <div className="answer-block">
              <span className="assistant-avatar">
                <Sparkles size={17} />
              </span>
              <div className="answer-content">
                {response.concerns.length > 0 && (
                  <div className="concerns">
                    <h3>Concerns identified</h3>
                    <div>
                      {response.concerns.map((concern) => (
                        <CategoryTag key={concern.category} category={concern.category} />
                      ))}
                      {index === turns.length - 1 && (
                        <button
                          className="plain-link"
                          type="button"
                          onClick={() =>
                            setCorrections(response.concerns.map((concern) => concern.category))
                          }
                        >
                          Edit concerns
                        </button>
                      )}
                    </div>
                  </div>
                )}
                <p className="answer-text">{response.answer}</p>
                {response.clarificationRequired && !response.urgent && (
                  <p className="muted">
                    You can add details about the type of support you need in your next message.
                  </p>
                )}
                {response.resources?.length ? (
                  <div className="answer-resources">
                    <h3>Recommended resources</h3>
                    {response.resources.map((item) => (
                      <div className="answer-resource" key={item.id}>
                        <Link href={`/resources/${item.id}`}>
                          {item.title} <ArrowRight size={15} />
                        </Link>
                        <p>
                          {item.department.name} · {item.department.email}
                        </p>
                        {item.schemes[0] && (
                          <Link className="subtle-link" href={`/eligibility/${item.schemes[0].id}`}>
                            Check eligibility
                          </Link>
                        )}
                      </div>
                    ))}
                  </div>
                ) : null}
                {!!response.nextSteps.length && (
                  <div className="answer-resources">
                    <h3>Suggested next steps</h3>
                    <ul className="bullet-list">
                      {response.nextSteps.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <Citations items={response.citations} />
                {response.urgent && <HelpBanner urgent />}
                {!personal &&
                  !response.urgent &&
                  !response.insufficientEvidence &&
                  response.citations.length > 0 && (
                    <Button
                      variant="secondary"
                      size="small"
                      disabled={plan.isPending}
                      onClick={() =>
                        plan.mutate({
                          value: asked,
                          selected: response.concerns.map((item) => item.category),
                        })
                      }
                    >
                      <MapPinned size={16} />
                      {plan.isPending ? 'Generating…' : 'Generate support plan'}
                    </Button>
                  )}
              </div>
            </div>
          </div>
        ))}
        {activeQuestion && (
          <div className="chat-turn">
            <div className="student-bubble">{activeQuestion}</div>
            {message.isPending && (
              <div className="answer-block">
                <span className="assistant-avatar">
                  <Sparkles size={17} />
                </span>
                <div className="answer-content">
                  <p className="muted">Searching {personal ? 'your sources' : 'university policies'}…</p>
                  <Skeleton lines={2} />
                </div>
              </div>
            )}
          </div>
        )}
        {message.error && (
          <LoadError error={message.error} retry={() => send(activeQuestion || question)} />
        )}
        {plan.error && <LoadError error={plan.error} />}
        <div ref={latest} />
      </div>
      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault()
          send(question)
        }}
      >
        <div>
          <textarea
            ref={input}
            rows={2}
            aria-label={personal ? 'Ask about your sources' : 'Ask the support assistant'}
            placeholder={
              personal ? 'Ask a question about your selected sources…' : 'Ask about university support…'
            }
            value={question}
            maxLength={2500}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                send(question)
              }
            }}
          />
          <Button
            type="submit"
            size="icon"
            aria-label="Send question"
            disabled={question.trim().length < 3 || message.isPending || (personal && !ids.length)}
          >
            <ArrowUp size={19} />
          </Button>
        </div>
        <small>
          {personal
            ? 'Answers use the sources you select.'
            : 'Check cited policies before acting. For urgent help, contact a person.'}
        </small>
      </form>
      {corrections && (
        <Modal
          title="Edit detected concerns"
          description="Choose the support categories that fit your situation."
          close={() => setCorrections(null)}
        >
          <div className="stack">
            {categories.map((category) => (
              <label className="checkbox-line" key={category}>
                <input
                  type="checkbox"
                  checked={corrections.includes(category)}
                  onChange={(event) =>
                    setCorrections(
                      event.target.checked
                        ? [...corrections, category]
                        : corrections.filter((item) => item !== category),
                    )
                  }
                />
                {getCategory(category).title}
              </label>
            ))}
            <Button
              disabled={!corrections.length || message.isPending}
              onClick={() => {
                const chosen = corrections
                setCorrections(null)
                send(turns.at(-1)!.question, chosen)
              }}
            >
              Update guidance
            </Button>
          </div>
        </Modal>
      )}
      {plan.data && (
        <Modal
          title="Preview your support plan"
          description="Review the steps before saving this plan to your account."
          close={() => {
            plan.reset()
            save.reset()
          }}
          drawer
        >
          <PlanContent plan={plan.data} />
          {save.error && <LoadError error={save.error} />}
          <Button disabled={save.isPending} onClick={() => save.mutate(plan.data.token)}>
            <Check size={16} /> {save.isPending ? 'Saving…' : 'Save support plan'}
          </Button>
        </Modal>
      )}
    </div>
  )
}
export function Assistant() {
  return (
    <>
      <PageHeading
        title="AI Support Assistant"
        description="Get personalised guidance grounded in published university policies."
      />
      <Chat />
      <div className="page-help">
        <HelpBanner />
      </div>
    </>
  )
}

export function DocumentStatus({ document }: { document: Source }) {
  const labels = {
    COMPLETED: 'Indexed',
    PENDING: 'Pending',
    PROCESSING: 'Indexing',
    FAILED: 'Indexing failed',
  }
  return (
    <span
      className={`status status-${document.deleting ? 'failed' : document.indexingStatus.toLowerCase()}`}
    >
      <span />
      {document.deleting ? 'Deletion pending' : labels[document.indexingStatus]}
    </span>
  )
}
type DocumentFormOptions = {
  path: string
  close: () => void
  complete: (document: Source) => void
  pasted?: boolean
  university?: boolean
}
export function DocumentForm({
  path,
  close,
  complete,
  pasted = false,
  university = false,
}: DocumentFormOptions) {
  const [progress, setProgress] = useState(0)
  const departments = useQuery({
    queryKey: ['admin-departments'],
    enabled: university,
    queryFn: () => api<{ id: string; name: string }[]>('/admin/departments'),
  })
  const submission = useMutation({
    mutationFn: (data: FormData) =>
      pasted
        ? api<Source>(path, {
            method: 'POST',
            body: { title: data.get('title'), text: data.get('text') },
          })
        : upload<Source>(path, data, setProgress),
    onSuccess: complete,
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    for (const [key, value] of data.entries()) if (value === '') data.delete(key)
    setProgress(0)
    submission.mutate(data)
  }
  return (
    <Modal
      title={pasted ? 'Paste notes' : university ? 'Upload a university policy' : 'Upload a source'}
      description={
        pasted
          ? 'Give your notes a title and paste plain text below.'
          : 'Choose a text-searchable PDF, DOCX or TXT file up to 4 MB.'
      }
      close={close}
    >
      <form className="stack" onSubmit={submit}>
        <label className="field">
          Title {pasted || university ? '' : '(optional)'}
          <input
            className="input"
            name="title"
            maxLength={180}
            required={pasted || university}
            placeholder={pasted ? 'Operating system notes' : 'Document title'}
          />
        </label>
        {pasted ? (
          <label className="field">
            Notes
            <textarea
              className="input"
              name="text"
              rows={8}
              maxLength={120000}
              required
              placeholder="Paste your notes here…"
            />
          </label>
        ) : (
          <label className="field">
            Document file
            <span className="upload-field">
              <UploadCloud size={21} />
              <input name="file" type="file" accept=".pdf,.docx,.txt" required />
            </span>
          </label>
        )}
        {university && (
          <>
            <label className="field">
              Category
              <select className="input" name="category" defaultValue="">
                <option value="">Choose a category</option>
                {categories.map((key) => (
                  <option key={key} value={key}>
                    {getCategory(key).title}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Department
              <select className="input" name="departmentId" defaultValue="">
                <option value="">Choose a department</option>
                {departments.data?.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Effective date
              <input className="input" name="effectiveDate" type="date" />
            </label>
          </>
        )}
        {!university && (
          <p className="muted">
            Uploaded text and relevant excerpts are processed through OpenAI. Avoid uploading
            confidential records or unnecessary personal information.
          </p>
        )}
        {submission.isPending && (
          <div role="status">
            <p>{pasted || progress >= 100 ? 'Indexing document…' : `Uploading ${progress}%…`}</p>
            {!pasted && <progress value={progress} max={100} />}
          </div>
        )}
        {submission.error && <LoadError error={submission.error} />}
        <div className="form-actions">
          <Button variant="secondary" onClick={close} disabled={submission.isPending}>
            Cancel
          </Button>
          <Button type="submit" disabled={submission.isPending}>
            {pasted ? 'Add notes' : 'Upload document'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
export function Sources() {
  const client = useQueryClient()
  const preview = usePreview()
  const [selected, setSelected] = useState<string[]>([])
  const [form, setForm] = useState<'upload' | 'text' | null>(null)
  const [remove, setRemove] = useState<Source | null>(null)
  const [notice, setNotice] = useState('')
  const [tab, setTab] = useState<'sources' | 'chat'>('sources')
  const sourceList = useQuery({
    queryKey: ['sources'],
    queryFn: () => api<Source[]>('/sources'),
    refetchInterval: (query) =>
      query.state.data?.some((item) => item.indexingStatus === 'PROCESSING') ? 3500 : false,
  })
  const refresh = () => client.invalidateQueries({ queryKey: ['sources'] })
  const reindex = useMutation({
    mutationFn: (id: string) => api<Source>(`/sources/${id}/reindex`, { method: 'POST' }),
    onSettled: refresh,
    onSuccess: (item) =>
      setNotice(
        item.indexingStatus === 'COMPLETED'
          ? 'Source indexed.'
          : 'Indexing could not finish. See the source status below.',
      ),
  })
  const deletion = useMutation({
    mutationFn: (id: string) => api(`/sources/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setSelected((previous) => previous.filter((id) => id !== remove?.id))
      setRemove(null)
      setNotice('Source deleted.')
    },
    onSettled: refresh,
  })
  const ready = selected.filter((id) =>
    sourceList.data?.some(
      (item) => item.id === id && item.indexingStatus === 'COMPLETED' && !item.deleting,
    ),
  )
  return (
    <>
      <PageHeading
        title="My Sources"
        description="Work with your own notes and documents in a private workspace."
      />
      <div className="sources-tabs">
        <Button variant={tab === 'sources' ? 'primary' : 'secondary'} onClick={() => setTab('sources')}>
          Sources
        </Button>
        <Button variant={tab === 'chat' ? 'primary' : 'secondary'} onClick={() => setTab('chat')}>
          Conversation
        </Button>
      </div>
      <div className="sources-layout">
        <section className={`panel source-sidebar ${tab !== 'sources' ? 'mobile-hidden' : ''}`}>
          <div className="source-top">
            <h2>Sources</h2>
            <span>{sourceList.data?.length ?? '–'}</span>
          </div>
          <div className="source-buttons">
            <Button size="small" onClick={() => setForm('upload')}>
              <Plus size={17} /> Upload
            </Button>
            <Button variant="secondary" size="small" onClick={() => setForm('text')}>
              <FilePlus2 size={16} /> Paste text
            </Button>
          </div>
          {notice && (
            <p className="notice calm" role="status">
              {notice}
            </p>
          )}
          {sourceList.isPending ? (
            <Skeleton lines={2} />
          ) : sourceList.error ? (
            <LoadError error={sourceList.error} retry={() => sourceList.refetch()} />
          ) : !sourceList.data?.length ? (
            <Empty
              title="No sources yet"
              detail="Upload a document or paste notes to start."
              icon={FolderOpen}
            />
          ) : (
            sourceList.data.map((item) => (
              <div className="source-item" key={item.id}>
                <div className="source-item-title">
                  <input
                    aria-label={`Select ${item.title}`}
                    type="checkbox"
                    disabled={item.indexingStatus !== 'COMPLETED' || item.deleting}
                    checked={ready.includes(item.id)}
                    onChange={(event) =>
                      setSelected(
                        event.target.checked
                          ? [...selected, item.id]
                          : selected.filter((id) => id !== item.id),
                      )
                    }
                  />
                  <FileText size={17} />
                  <strong>{item.title}</strong>
                </div>
                <p className="muted">
                  {item.originalFileName.split('.').at(-1)?.toUpperCase()} ·{' '}
                  {new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(
                    new Date(item.createdAt),
                  )}
                </p>
                <DocumentStatus document={item} />
                {item.indexingError && <p className="error-text source-error">{item.indexingError}</p>}
                <div className="source-actions">
                  {!item.deleting && (
                    <Button
                      variant="ghost"
                      size="small"
                      onClick={() => preview({ documentId: item.id, documentTitle: item.title })}
                    >
                      <Eye size={15} /> Preview
                    </Button>
                  )}
                  {!item.deleting && item.indexingStatus !== 'COMPLETED' && (
                    <Button
                      variant="ghost"
                      size="small"
                      disabled={reindex.isPending}
                      onClick={() => reindex.mutate(item.id)}
                    >
                      <RotateCcw size={14} />{' '}
                      {reindex.isPending && reindex.variables === item.id
                        ? 'Indexing…'
                        : 'Retry indexing'}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${item.title}`}
                    onClick={() => setRemove(item)}
                  >
                    <Trash2 size={16} />
                  </Button>
                </div>
              </div>
            ))
          )}
          {reindex.error && <LoadError error={reindex.error} />}
          <p className="source-privacy">
            <LockKeyhole size={15} /> Only you can access your sources.
          </p>
        </section>
        <div className={tab !== 'chat' ? 'mobile-hidden' : ''}>
          <Chat personal ids={ready} />
        </div>
      </div>
      {form && (
        <DocumentForm
          path={form === 'upload' ? '/sources/upload' : '/sources/text'}
          pasted={form === 'text'}
          close={() => setForm(null)}
          complete={(item) => {
            refresh()
            setForm(null)
            setNotice(
              item.indexingStatus === 'COMPLETED'
                ? 'Source added and indexed.'
                : 'Source saved. Review its indexing status.',
            )
            if (item.indexingStatus === 'COMPLETED') setSelected((previous) => [...previous, item.id])
          }}
        />
      )}
      {remove && (
        <Modal
          title="Delete this source?"
          description={`“${remove.title}” and its searchable excerpts will be removed.`}
          close={() => {
            setRemove(null)
            deletion.reset()
          }}
        >
          <div className="stack">
            {deletion.error && <LoadError error={deletion.error} />}
            <div className="form-actions">
              <Button variant="secondary" onClick={() => setRemove(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={deletion.isPending}
                onClick={() => deletion.mutate(remove.id)}
              >
                {deletion.isPending ? 'Deleting…' : 'Delete source'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
