'use client'
import Link from 'next/link'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  BookOpen,
  Building2,
  ClipboardCheck,
  Database,
  Eye,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { api } from '@/lib/api'
import type { Department, Question, Resource, Scheme, Source } from '@/lib/types'
import {
  categories,
  getCategory,
  CategoryTag,
  Empty,
  FictionalNotice,
  LoadError,
  PageHeading,
  Skeleton,
  usePreview,
} from './shared'
import { DocumentForm, DocumentStatus } from './assistant'
import { QuestionField } from './plans'
import { Button } from './ui/button'
import { Modal } from './ui/dialog'

type AdminItem = Source | Department | Resource | Scheme
const tabs = {
  documents: {
    title: 'University Knowledge Base',
    detail: 'Manage university policies, original documents and indexing.',
    singular: 'policy',
    icon: Database,
  },
  resources: {
    title: 'Support Resources',
    detail: 'Manage the services students see in the resource library.',
    singular: 'resource',
    icon: BookOpen,
  },
  departments: {
    title: 'Departments',
    detail: 'Maintain the teams and contact information shown to students.',
    singular: 'department',
    icon: Building2,
  },
  eligibility: {
    title: 'Eligibility Schemes',
    detail: 'Maintain policy-backed screening questions and rules.',
    singular: 'scheme',
    icon: ClipboardCheck,
  },
}
type Tab = keyof typeof tabs
const path = (tab: Tab) => `/admin/${tab}`
const key = (tab: Tab) => [`admin-${tab}`]
function Dashboard() {
  return (
    <>
      <PageHeading
        title="Administration"
        description="Manage the policies and university support information available to students."
        action={<FictionalNotice />}
      />
      <div className="resources-grid">
        {(Object.keys(tabs) as Tab[]).map((tab) => {
          const item = tabs[tab]
          const Icon = item.icon
          return (
            <Link href={path(tab)} className="panel resource-card" key={tab}>
              <div className="resource-card-top">
                <span className="category-icon tone-academic">
                  <Icon size={20} />
                </span>
              </div>
              <h2>{item.title}</h2>
              <p>{item.detail}</p>
              <div className="card-footer">
                <span>Open workspace</span>
                <ArrowRight size={17} />
              </div>
            </Link>
          )
        })}
      </div>
    </>
  )
}
export function Admin({ tab }: { tab?: string }) {
  return tab ? <AdminTable key={tab} tab={tab as Tab} /> : <Dashboard />
}
function AdminTable({ tab }: { tab: Tab }) {
  const item = tabs[tab]
  const client = useQueryClient()
  const preview = usePreview()
  const [editor, setEditor] = useState<AdminItem | 'new' | null>(null)
  const [remove, setRemove] = useState<AdminItem | null>(null)
  const [questionnaire, setQuestionnaire] = useState<Scheme | null>(null)
  const [status, setStatus] = useState('')
  const [filter, setFilter] = useState('')
  const records = useQuery({
    queryKey: key(tab),
    queryFn: () => api<AdminItem[]>(path(tab)),
    refetchInterval: (query) =>
      tab === 'documents' &&
      query.state.data?.some((record) => (record as Source).indexingStatus === 'PROCESSING')
        ? 3500
        : false,
  })
  const refresh = () => client.invalidateQueries({ queryKey: key(tab) })
  const mutate = useMutation({
    mutationFn: ({ record, action }: { record: AdminItem; action: 'delete' | 'index' | 'publish' }) => {
      const endpoint = `${path(tab)}/${record.id}`
      if (action === 'delete') return api(endpoint, { method: 'DELETE' })
      if (action === 'index') return api<Source>(`${endpoint}/index`, { method: 'POST' })
      return api(endpoint, { method: 'PATCH', body: { isPublished: !(record as Source).isPublished } })
    },
    onSuccess: (result, { action, record }) => {
      setRemove(null)
      setStatus(
        action === 'delete'
          ? tab === 'documents'
            ? 'Policy deleted.'
            : `${item.singular[0].toUpperCase()}${item.singular.slice(1)} deactivated.`
          : action === 'index'
            ? (result as Source).indexingStatus === 'COMPLETED'
              ? 'Policy indexed.'
              : 'Review the policy’s indexing status.'
            : (record as Source).isPublished
              ? 'Policy deactivated.'
              : 'Policy published.',
      )
    },
    onSettled: refresh,
  })
  const name = (record: AdminItem) => ('title' in record ? record.title : record.name)
  const filtered = records.data?.filter((record) =>
    name(record).toLowerCase().includes(filter.trim().toLowerCase()),
  )
  return (
    <>
      <PageHeading
        title={item.title}
        description={item.detail}
        action={
          <Button
            onClick={() => {
              setEditor('new')
              setStatus('')
            }}
          >
            <Plus size={17} /> {tab === 'documents' ? 'Upload policy' : `Add ${item.singular}`}
          </Button>
        }
      />
      {status && (
        <p role="status" className="notice calm">
          {status}
        </p>
      )}
      {mutate.error && !remove && <LoadError error={mutate.error} />}
      <section className="panel admin-table">
        <div className="admin-toolbar">
          <strong>
            {filtered
              ? `${filtered.length} ${filtered.length === 1 ? item.singular : tab === 'eligibility' ? 'schemes' : tab === 'documents' ? 'policies' : tab}`
              : 'Records'}
          </strong>
          <input
            className="input"
            aria-label={`Filter ${item.title.toLowerCase()}`}
            placeholder={`Filter ${item.title.toLowerCase()}…`}
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
        </div>
        {records.isPending ? (
          <Skeleton />
        ) : records.error ? (
          <LoadError error={records.error} retry={() => records.refetch()} />
        ) : !filtered?.length ? (
          <Empty
            title={filter ? 'No matching records' : `No ${item.singular}s yet`}
            detail={filter ? 'Try another search.' : `Add a ${item.singular} to get started.`}
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">{tab === 'documents' ? 'Indexing' : 'Details'}</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((record) => {
                  const document = tab === 'documents' ? (record as Source) : null
                  const scheme = tab === 'eligibility' ? (record as Scheme) : null
                  return (
                    <tr key={record.id}>
                      <td>
                        <strong>{name(record)}</strong>
                        {document && (
                          <small>
                            {document.originalFileName}
                            {document.effectiveDate
                              ? ` · Effective ${new Date(document.effectiveDate).toISOString().slice(0, 10)}`
                              : ''}
                          </small>
                        )}
                        {scheme && (
                          <small>{scheme.policyDocument?.title || 'Policy reference missing'}</small>
                        )}
                      </td>
                      <td>
                        {document ? (
                          <>
                            <DocumentStatus document={document} />
                            <small>
                              {document._count?.chunks ?? 0} chunks
                              {document.pageCount ? ` · ${document.pageCount} pages` : ''}
                            </small>
                            {document.indexingError && (
                              <small className="error-text">{document.indexingError}</small>
                            )}
                          </>
                        ) : tab === 'resources' ? (
                          <CategoryTag category={(record as Resource).category} />
                        ) : tab === 'departments' ? (
                          <span>{(record as Department).email}</span>
                        ) : (
                          <span>{scheme?.questions.length} questions</span>
                        )}
                      </td>
                      <td>
                        <span
                          className={`status status-${document ? (document.isPublished ? 'completed' : 'pending') : (record as Department).isActive ? 'completed' : 'pending'}`}
                        >
                          <span />
                          {document
                            ? document.isPublished
                              ? 'Published'
                              : 'Draft'
                            : (record as Department).isActive
                              ? 'Active'
                              : 'Inactive'}
                        </span>
                        {scheme && !scheme.policyDocument?.isPublished && (
                          <small className="error-text">Policy review required</small>
                        )}
                      </td>
                      <td>
                        <div className="table-actions">
                          {!document?.deleting && (
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Edit ${name(record)}`}
                              onClick={() => setEditor(record)}
                            >
                              <Pencil size={16} />
                            </Button>
                          )}
                          {document && !document.deleting && (
                            <>
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Preview ${name(record)}`}
                                onClick={() =>
                                  preview({ documentId: document.id, documentTitle: document.title })
                                }
                              >
                                <Eye size={17} />
                              </Button>
                              {document.indexingStatus !== 'COMPLETED' && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  disabled={mutate.isPending}
                                  aria-label={`Index ${name(record)}`}
                                  onClick={() => mutate.mutate({ record, action: 'index' })}
                                >
                                  <RefreshCw size={16} />
                                </Button>
                              )}
                              <Button
                                variant="secondary"
                                size="small"
                                disabled={mutate.isPending}
                                onClick={() => mutate.mutate({ record, action: 'publish' })}
                              >
                                {document.isPublished ? 'Deactivate' : 'Publish'}
                              </Button>
                            </>
                          )}
                          {scheme && (
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Preview questionnaire for ${scheme.title}`}
                              onClick={() => setQuestionnaire(scheme)}
                            >
                              <Eye size={17} />
                            </Button>
                          )}
                          {tab === 'documents' && (
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Delete ${name(record)}`}
                              onClick={() => setRemove(record)}
                            >
                              <Trash2 size={16} />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {editor === 'new' && tab === 'documents' ? (
        <DocumentForm
          path="/admin/documents/upload"
          university
          close={() => {
            setEditor(null)
            refresh()
          }}
          complete={(document) => {
            setEditor(null)
            refresh()
            setStatus(
              document.indexingStatus === 'COMPLETED'
                ? 'Policy uploaded and indexed.'
                : 'Policy uploaded. Review its indexing status.',
            )
          }}
        />
      ) : (
        editor && (
          <AdminEditor
            tab={tab}
            record={editor === 'new' ? undefined : editor}
            close={() => setEditor(null)}
            complete={() => {
              setEditor(null)
              refresh()
              setStatus('Changes saved.')
            }}
          />
        )
      )}
      {remove && (
        <Modal
          title="Delete this policy?"
          description={`“${name(remove)}” will be removed. Any eligibility schemes that use it will need review.`}
          close={() => {
            setRemove(null)
            mutate.reset()
          }}
        >
          <div className="stack">
            {mutate.error && <LoadError error={mutate.error} />}
            <div className="form-actions">
              <Button variant="secondary" onClick={() => setRemove(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={mutate.isPending}
                onClick={() => mutate.mutate({ record: remove, action: 'delete' })}
              >
                Delete policy
              </Button>
            </div>
          </div>
        </Modal>
      )}
      {questionnaire && (
        <QuestionnairePreview scheme={questionnaire} close={() => setQuestionnaire(null)} />
      )}
    </>
  )
}
function QuestionnairePreview({ scheme, close }: { scheme: Scheme; close: () => void }) {
  const [answers, setAnswers] = useState<Record<string, string | number | boolean | undefined>>({})
  return (
    <Modal title="Questionnaire preview" description={scheme.title} close={close}>
      <div className="stack">
        {scheme.questions.map((question, index) => (
          <QuestionField
            question={question}
            index={index}
            key={question.id}
            value={answers[question.id]}
            update={(value) => setAnswers((previous) => ({ ...previous, [question.id]: value }))}
          />
        ))}
      </div>
    </Modal>
  )
}
const lines = (value: FormDataEntryValue | null) =>
  String(value || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
const split = (value: string) =>
  value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      {label}
      {children}
    </label>
  )
}
function Text({
  label,
  name,
  value,
  type = 'text',
  required = true,
}: {
  label: string
  name: string
  value?: string
  type?: string
  required?: boolean
}) {
  return (
    <Field label={label}>
      <input className="input" name={name} defaultValue={value || ''} required={required} type={type} />
    </Field>
  )
}
type EditableRule = {
  id?: string
  questionId: string
  operator: string
  value: string
  explanation: string
  ruleType: string
  editorId: string
}
const defaultQuestion = (): Question => ({
  id: crypto.randomUUID(),
  question: '',
  inputType: 'boolean',
  options: [],
  isRequired: true,
})
const defaultRule = (questionId: string): EditableRule => ({
  questionId,
  operator: 'equals',
  value: 'true',
  explanation: '',
  ruleType: 'condition',
  editorId: crypto.randomUUID(),
})
function AdminEditor({
  tab,
  record,
  close,
  complete,
}: {
  tab: Tab
  record?: AdminItem
  close: () => void
  complete: () => void
}) {
  const dep = record as Department | undefined
  const res = record as Resource | undefined
  const doc = record as Source | undefined
  const scheme = record as Scheme | undefined
  const relatedDepartments = useQuery({
    queryKey: key('departments'),
    enabled: tab === 'resources' || tab === 'documents',
    queryFn: () => api<Department[]>(path('departments')),
  })
  const relatedResources = useQuery({
    queryKey: key('resources'),
    enabled: tab === 'eligibility',
    queryFn: () => api<Resource[]>(path('resources')),
  })
  const relatedPolicies = useQuery({
    queryKey: key('documents'),
    enabled: tab === 'resources' || tab === 'eligibility',
    queryFn: () => api<Source[]>(path('documents')),
  })
  const [questions, setQuestions] = useState<Question[]>(() => scheme?.questions || [defaultQuestion()])
  const [rules, setRules] = useState<EditableRule[]>(
    () =>
      scheme?.rules?.map((rule) => ({
        ...rule,
        editorId: rule.id || crypto.randomUUID(),
        value: Array.isArray(rule.expectedValue)
          ? rule.expectedValue.join(', ')
          : String(rule.expectedValue),
      })) || [defaultRule(questions[0].id)],
  )
  const save = useMutation({
    mutationFn: (body: unknown) =>
      api(`${path(tab)}${record ? '/' + record.id : ''}`, { method: record ? 'PATCH' : 'POST', body }),
    onSuccess: complete,
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const text = (name: string) => String(fields.get(name) || '')
    const active = fields.has('isActive')
    if (tab === 'departments') {
      save.mutate({
        name: text('name'),
        description: text('description'),
        email: text('email'),
        phone: text('phone'),
        location: text('location'),
        workingHours: text('workingHours'),
        isActive: active,
      })
    } else if (tab === 'resources') {
      save.mutate({
        title: text('title'),
        description: text('description'),
        category: text('category'),
        departmentId: text('departmentId'),
        eligibility: text('eligibility'),
        applicationProcedure: lines(fields.get('applicationProcedure')),
        requiredDocuments: lines(fields.get('requiredDocuments')),
        documentIds: fields.getAll('documentIds'),
        isActive: active,
      })
    } else if (tab === 'documents') {
      save.mutate({
        title: text('title'),
        category: text('category') || null,
        departmentId: text('departmentId') || null,
        effectiveDate: text('effectiveDate') || null,
      })
    } else {
      save.mutate({
        title: text('title'),
        description: text('description'),
        resourceId: text('resourceId'),
        policyDocumentId: text('policyDocumentId'),
        isActive: active,
        questions: questions.map(({ id, question, inputType, options, isRequired }) => ({
          id,
          question,
          inputType,
          options,
          isRequired,
        })),
        rules: rules.map(({ id, questionId, operator, value, explanation, ruleType }) => {
          const type = questions.find((question) => question.id === questionId)?.inputType
          const cast = (item: string) =>
            type === 'number'
              ? item.trim()
                ? Number(item)
                : null
              : type === 'boolean'
                ? item === 'true'
                  ? true
                  : item === 'false'
                    ? false
                    : null
                : item.trim()
          return {
            id,
            questionId,
            operator,
            expectedValue: operator === 'in' ? split(value).map(cast) : cast(value),
            explanation,
            ruleType,
          }
        }),
      })
    }
  }
  const title = `${record ? 'Edit' : 'Add'} ${tabs[tab].singular}`
  return (
    <Modal
      title={title}
      description={
        tab === 'eligibility'
          ? 'Link an approved university policy and configure the screening questionnaire.'
          : undefined
      }
      close={close}
      drawer={tab !== 'departments'}
    >
      <form className="stack" onSubmit={submit}>
        <Text
          label={tab === 'departments' ? 'Name' : 'Title'}
          name={tab === 'departments' ? 'name' : 'title'}
          value={tab === 'departments' ? dep?.name : res?.title}
        />
        {tab !== 'documents' && (
          <Field label="Description">
            <textarea
              className="input"
              name="description"
              rows={3}
              defaultValue={dep?.description}
              required
            />
          </Field>
        )}
        {(tab === 'documents' || tab === 'resources') && (
          <>
            <Field label="Category">
              <select
                className="input"
                name="category"
                defaultValue={res?.category ?? ''}
                required={tab === 'resources'}
              >
                <option value="">Choose a category</option>
                {categories.map((value) => (
                  <option key={value} value={value}>
                    {getCategory(value).title}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Department">
              <select
                className="input"
                name="departmentId"
                defaultValue={res?.departmentId ?? ''}
                required={tab === 'resources'}
              >
                <option value="">Choose a department</option>
                {relatedDepartments.data?.map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.name}
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}
        {tab === 'documents' && (
          <Text
            label="Effective date"
            name="effectiveDate"
            type="date"
            value={doc?.effectiveDate?.slice(0, 10)}
            required={false}
          />
        )}
        {tab === 'departments' && (
          <>
            <Text label="Email address" name="email" value={dep?.email} type="email" />
            <Text label="Phone (optional)" name="phone" value={dep?.phone} type="tel" required={false} />
            <Text label="Location" name="location" value={dep?.location} />
            <Text label="Working hours" name="workingHours" value={dep?.workingHours} />
          </>
        )}
        {tab === 'resources' && (
          <>
            <Field label="Eligibility guidance">
              <textarea
                className="input"
                name="eligibility"
                defaultValue={res?.eligibility}
                rows={3}
                required
              />
            </Field>
            <Field label="Application steps (one per line)">
              <textarea
                className="input"
                name="applicationProcedure"
                defaultValue={res?.applicationProcedure?.join('\n')}
                rows={4}
                required
              />
            </Field>
            <Field label="Required documents (one per line)">
              <textarea
                className="input"
                name="requiredDocuments"
                defaultValue={res?.requiredDocuments?.join('\n')}
                rows={3}
              />
            </Field>
            <div className="stack">
              <h3>Linked university policies</h3>
              {relatedPolicies.data
                ?.filter((item) => !item.deleting)
                .map((policy) => (
                  <label className="checkbox-line" key={policy.id}>
                    <input
                      type="checkbox"
                      name="documentIds"
                      value={policy.id}
                      defaultChecked={res?.documents?.some((link) => link.document.id === policy.id)}
                    />
                    {policy.title}
                  </label>
                ))}
            </div>
          </>
        )}
        {tab === 'eligibility' && (
          <>
            <Field label="Support resource">
              <select
                className="input"
                name="resourceId"
                defaultValue={scheme?.resourceId ?? ''}
                required
              >
                <option value="">Choose a resource</option>
                {relatedResources.data?.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Approved policy">
              <select
                className="input"
                name="policyDocumentId"
                defaultValue={scheme?.policyDocumentId ?? ''}
                required
              >
                <option value="">Choose a policy</option>
                {relatedPolicies.data
                  ?.filter((item) => !item.deleting)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                      {item.isPublished ? '' : ' (draft)'}
                    </option>
                  ))}
              </select>
            </Field>
            <div className="stack">
              <h3>Questions</h3>
              {questions.map((question, index) => (
                <div className="editor-group stack" key={question.id}>
                  <strong>Question {index + 1}</strong>
                  <Field label="Question text">
                    <input
                      className="input"
                      required
                      value={question.question}
                      onChange={(event) =>
                        setQuestions((previous) =>
                          previous.map((item) =>
                            item.id === question.id ? { ...item, question: event.target.value } : item,
                          ),
                        )
                      }
                    />
                  </Field>
                  <Field label="Answer type">
                    <select
                      className="input"
                      value={question.inputType}
                      onChange={(event) =>
                        setQuestions((previous) =>
                          previous.map((item) =>
                            item.id === question.id
                              ? {
                                  ...item,
                                  inputType: event.target.value as Question['inputType'],
                                  options: [],
                                }
                              : item,
                          ),
                        )
                      }
                    >
                      <option value="boolean">Yes / No</option>
                      <option value="number">Number</option>
                      <option value="select">Multiple choice</option>
                    </select>
                  </Field>
                  {question.inputType === 'select' && (
                    <Field label="Choices (comma-separated)">
                      <input
                        className="input"
                        required
                        defaultValue={question.options.join(', ')}
                        onChange={(event) =>
                          setQuestions((previous) =>
                            previous.map((item) =>
                              item.id === question.id
                                ? { ...item, options: split(event.target.value) }
                                : item,
                            ),
                          )
                        }
                      />
                    </Field>
                  )}
                  <label className="checkbox-line">
                    <input
                      type="checkbox"
                      checked={question.isRequired}
                      onChange={(event) =>
                        setQuestions((previous) =>
                          previous.map((item) =>
                            item.id === question.id
                              ? { ...item, isRequired: event.target.checked }
                              : item,
                          ),
                        )
                      }
                    />
                    Required
                  </label>
                  {questions.length > 1 && (
                    <Button
                      variant="ghost"
                      size="small"
                      onClick={() => {
                        setQuestions((previous) => previous.filter((item) => item.id !== question.id))
                        setRules((previous) =>
                          previous.filter((item) => item.questionId !== question.id),
                        )
                      }}
                    >
                      Remove question
                    </Button>
                  )}
                </div>
              ))}
              <Button
                variant="secondary"
                size="small"
                onClick={() => {
                  const question = defaultQuestion()
                  setQuestions([...questions, question])
                  setRules([...rules, defaultRule(question.id)])
                }}
              >
                <Plus size={16} /> Add question
              </Button>
            </div>
            <div className="stack">
              <h3>Rules</h3>
              {rules.map((rule, index) => (
                <RuleEditor
                  key={rule.editorId}
                  rule={rule}
                  index={index}
                  questions={questions}
                  update={(value) =>
                    setRules((previous) =>
                      previous.map((item) =>
                        item.editorId === rule.editorId ? { ...item, ...value } : item,
                      ),
                    )
                  }
                  remove={
                    rules.length > 1
                      ? () =>
                          setRules((previous) =>
                            previous.filter((item) => item.editorId !== rule.editorId),
                          )
                      : undefined
                  }
                />
              ))}
              <Button
                variant="secondary"
                size="small"
                onClick={() => setRules([...rules, defaultRule(questions[0].id)])}
              >
                <Plus size={16} /> Add rule
              </Button>
            </div>
          </>
        )}
        {tab !== 'documents' && (
          <label className="checkbox-line">
            <input type="checkbox" name="isActive" defaultChecked={dep?.isActive ?? false} />
            Active and visible to students
          </label>
        )}
        {save.error && <LoadError error={save.error} />}
        <div className="form-actions">
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
function RuleEditor({
  rule,
  index,
  questions,
  update,
  remove,
}: {
  rule: EditableRule
  index: number
  questions: Question[]
  update: (value: Partial<EditableRule>) => void
  remove?: () => void
}) {
  return (
    <div className="editor-group stack">
      <strong>Rule {index + 1}</strong>
      <Field label="Question">
        <select
          className="input"
          value={rule.questionId}
          onChange={(event) => update({ questionId: event.target.value })}
        >
          {questions.map((item, i) => (
            <option key={item.id} value={item.id}>
              {item.question || `Question ${i + 1}`}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Comparison">
        <select
          className="input"
          value={rule.operator}
          onChange={(event) => update({ operator: event.target.value })}
        >
          <option value="equals">Equals</option>
          <option value="not_equals">Does not equal</option>
          <option value="in">Matches one of</option>
          <option value="greater_than_or_equal">At least</option>
          <option value="less_than_or_equal">At most</option>
        </select>
      </Field>
      <Field
        label={
          rule.operator === 'in'
            ? 'Expected values (comma-separated)'
            : 'Expected value (true or false for yes/no)'
        }
      >
        <input
          className="input"
          value={rule.value}
          onChange={(event) => update({ value: event.target.value })}
          required
        />
      </Field>
      <Field label="Condition shown in the result">
        <input
          className="input"
          value={rule.explanation}
          onChange={(event) => update({ explanation: event.target.value })}
          required
        />
      </Field>
      <Field label="If the rule is unmet">
        <select
          className="input"
          value={rule.ruleType}
          onChange={(event) => update({ ruleType: event.target.value })}
        >
          <option value="condition">Flag an unmet condition</option>
          <option value="evidence">Ask for more information</option>
        </select>
      </Field>
      {remove && (
        <Button variant="ghost" size="small" onClick={remove}>
          Remove rule
        </Button>
      )}
    </div>
  )
}
