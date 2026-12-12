'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  ClipboardCheck,
  FileText,
  MapPinned,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { api } from '@/lib/api'
import type { EligibilityResult, Plan, Question, Scheme } from '@/lib/types'
import { CategoryTag, Citations, Empty, LoadError, PageHeading, Skeleton, usePreview } from './shared'
import { Button } from './ui/button'
import { Modal } from './ui/dialog'

const outcomes = {
  POTENTIALLY_ELIGIBLE: {
    title: 'Potentially eligible',
    message:
      'Your answers meet the configured screening conditions. Review the required documents and application steps.',
  },
  MORE_INFORMATION: {
    title: 'Additional information required',
    message: 'Review the outstanding information or documents before proceeding.',
  },
  CONDITIONS_NOT_MET: {
    title: 'Some eligibility conditions are not met',
    message: 'Review the conditions below. The department can explain other support options.',
  },
}
type ResponseValue = string | number | boolean
export function QuestionField({
  question,
  index,
  value,
  update,
}: {
  question: Question
  index: number
  value?: ResponseValue
  update: (value: ResponseValue | undefined) => void
}) {
  return (
    <fieldset className="question">
      <legend>
        <span>{index + 1}</span>
        {question.question}
      </legend>
      {question.inputType === 'boolean' ? (
        <div className="choices">
          {[true, false].map((option) => (
            <label className={`choice ${value === option ? 'choice-active' : ''}`} key={String(option)}>
              <input
                name={question.id}
                type="radio"
                checked={value === option}
                onChange={() => update(option)}
              />
              {option ? 'Yes' : 'No'}
            </label>
          ))}
        </div>
      ) : question.inputType === 'select' ? (
        <select
          className="input"
          aria-label={question.question}
          value={value === undefined ? '' : String(question.options.findIndex((item) => item === value))}
          onChange={(event) =>
            update(event.target.value === '' ? undefined : question.options[Number(event.target.value)])
          }
        >
          <option value="">Choose an answer</option>
          {question.options.map((option, i) => (
            <option key={i} value={i}>
              {String(option)}
            </option>
          ))}
        </select>
      ) : (
        <input
          type="number"
          step="any"
          className="input"
          aria-label={question.question}
          value={typeof value === 'number' ? value : ''}
          onChange={(event) =>
            update(event.target.value === '' ? undefined : event.target.valueAsNumber)
          }
        />
      )}
    </fieldset>
  )
}
function Questionnaire({ scheme }: { scheme: Scheme }) {
  const preview = usePreview()
  const [answers, setAnswers] = useState<Record<string, ResponseValue>>({})
  const result = useMutation({
    mutationFn: () =>
      api<EligibilityResult>(`/eligibility/schemes/${scheme.id}/check`, {
        method: 'POST',
        body: { answers },
      }),
  })
  return (
    <div className="detail-layout">
      <div className="stack">
        <section className="panel padded detail-section">
          <h2>Screening questions</h2>
          <p>
            Your answers are used to calculate this result and are kept only while you are on this page.
          </p>
          <form
            className="stack"
            onSubmit={(event) => {
              event.preventDefault()
              result.mutate()
            }}
          >
            {scheme.questions.map((question, index) => (
              <QuestionField
                question={question}
                index={index}
                key={question.id}
                value={answers[question.id]}
                update={(value) => {
                  result.reset()
                  setAnswers((previous) => {
                    const next = { ...previous }
                    if (value === undefined) delete next[question.id]
                    else next[question.id] = value
                    return next
                  })
                }}
              />
            ))}
            <Button type="submit" disabled={result.isPending}>
              {result.isPending ? 'Checking…' : 'Check eligibility'} <ArrowRight size={16} />
            </Button>
          </form>
        </section>
        {result.error && <LoadError error={result.error} retry={() => result.mutate()} />}
        {result.data && (
          <section className="panel padded detail-section outcome" role="status">
            <div
              className={`notice ${result.data.outcome === 'POTENTIALLY_ELIGIBLE' ? 'calm' : 'warning'}`}
            >
              {result.data.outcome === 'POTENTIALLY_ELIGIBLE' ? (
                <CheckCircle2 size={21} />
              ) : (
                <CircleAlert size={21} />
              )}
              <div>
                <h2>{outcomes[result.data.outcome].title}</h2>
                <p>{outcomes[result.data.outcome].message}</p>
              </div>
            </div>
            {(
              [
                ['Conditions satisfied', result.data.satisfied],
                ['Conditions not met', result.data.unsatisfied],
                ['Missing information', result.data.missing],
                ['Required documents', result.data.requiredDocuments],
                ['How to apply', result.data.applicationProcedure],
              ] as const
            ).map(
              ([title, lines]) =>
                lines.length > 0 && (
                  <div key={title}>
                    <h3>{title}</h3>
                    <ul className="bullet-list">
                      {lines.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </div>
                ),
            )}
            <p>Authorised university staff determine final eligibility.</p>
          </section>
        )}
      </div>
      <aside className="stack">
        <section className="panel padded detail-section">
          <h2>Policy reference</h2>
          {scheme.policyDocument && (
            <button
              type="button"
              className="list-link"
              onClick={() =>
                preview({
                  documentId: scheme.policyDocument!.id,
                  documentTitle: scheme.policyDocument!.title,
                })
              }
            >
              <FileText size={18} />
              <span>
                <strong>{scheme.policyDocument.title}</strong>
              </span>
              <ChevronRight size={16} />
            </button>
          )}
          <p>Authorised university staff determine final eligibility for this scheme.</p>
          <Link className="text-link" href={`/resources/${scheme.resourceId}`}>
            View support resource <ArrowRight size={15} />
          </Link>
        </section>
      </aside>
    </div>
  )
}
export function Eligibility({ id }: { id?: string }) {
  const list = useQuery({
    queryKey: ['schemes'],
    enabled: !id,
    queryFn: () => api<Scheme[]>('/eligibility/schemes'),
  })
  const scheme = useQuery({
    queryKey: ['scheme', id],
    enabled: !!id,
    queryFn: () => api<Scheme>(`/eligibility/schemes/${id}`),
  })
  if (id)
    return (
      <>
        <Link className="back-link" href="/eligibility">
          <ArrowLeft size={16} /> All schemes
        </Link>
        {scheme.isPending ? (
          <Skeleton />
        ) : scheme.error || !scheme.data ? (
          <LoadError error={scheme.error} retry={() => scheme.refetch()} />
        ) : (
          <>
            <PageHeading title={scheme.data.title} description={scheme.data.description} />
            <Questionnaire key={id} scheme={scheme.data} />
          </>
        )}
      </>
    )
  return (
    <>
      <PageHeading
        title="Eligibility Checker"
        description="Check whether you may qualify for a university support scheme."
      />
      {list.isPending ? (
        <Skeleton />
      ) : list.error ? (
        <LoadError error={list.error} retry={() => list.refetch()} />
      ) : !list.data?.length ? (
        <Empty
          title="No current schemes"
          detail="Browse university resources or contact a department for guidance."
          icon={ClipboardCheck}
        />
      ) : (
        <div className="resources-grid">
          {list.data.map((item) => (
            <Link className="panel resource-card" href={`/eligibility/${item.id}`} key={item.id}>
              <div className="resource-card-top">
                <span className="category-icon tone-financial">
                  <ClipboardCheck size={21} />
                </span>
                <CategoryTag category={item.resource.category} />
              </div>
              <h2>{item.title}</h2>
              <p>{item.description}</p>
              <div className="card-footer">
                <span>
                  {item.questions.length} {item.questions.length === 1 ? 'question' : 'questions'}
                </span>
                <ArrowRight size={18} />
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}

export function PlanContent({
  plan,
  toggle,
  busy,
}: {
  plan: Plan
  toggle?: (id: string, completed: boolean) => void
  busy?: boolean
}) {
  const completed = plan.steps.filter((step) => step.isCompleted).length
  return (
    <div className="stack plan-content">
      <div className="plan-summary">
        <h2>{plan.title}</h2>
        <p>{plan.summary}</p>
        {plan.id && (
          <div className="plan-progress">
            <progress aria-label="Support plan progress" value={completed} max={plan.steps.length} />
            <span>
              {completed} of {plan.steps.length} steps complete
            </span>
          </div>
        )}
      </div>
      <div className="plan-steps">
        {plan.steps.map((step, index) => (
          <details open={index === 0} key={step.id || index} className="panel plan-step">
            <summary>
              <span className={`step-number ${step.isCompleted ? 'step-done' : ''}`}>
                {step.isCompleted ? <CheckCircle2 size={17} /> : index + 1}
              </span>
              <span className="plan-step-title">{step.title}</span>
              <ChevronDown size={17} />
            </summary>
            <div className="plan-step-body">
              <CategoryTag category={step.category} />
              <p>{step.description}</p>
              <ul className="bullet-list">
                {step.actions.map((action) => (
                  <li key={action}>{action}</li>
                ))}
              </ul>
              {step.resourceId && (
                <Link className="text-link" href={`/resources/${step.resourceId}`}>
                  View support resource <ArrowRight size={15} />
                </Link>
              )}
              <Citations items={step.sourceReferences} />
              {toggle && step.id && (
                <label className="checkbox-line">
                  <input
                    type="checkbox"
                    checked={!!step.isCompleted}
                    disabled={busy}
                    onChange={(event) => toggle(step.id!, event.target.checked)}
                  />{' '}
                  Step completed
                </label>
              )}
            </div>
          </details>
        ))}
      </div>
    </div>
  )
}
export function Plans({ id }: { id?: string }) {
  const client = useQueryClient()
  const router = useRouter()
  const [confirm, setConfirm] = useState(false)
  const list = useQuery({ queryKey: ['plans'], enabled: !id, queryFn: () => api<Plan[]>('/plans') })
  const single = useQuery({
    queryKey: ['plan', id],
    enabled: !!id,
    queryFn: () => api<Plan>(`/plans/${id}`),
  })
  const toggle = useMutation({
    mutationFn: ({ step, completed }: { step: string; completed: boolean }) =>
      api<Plan>(`/plans/${id}/steps/${step}`, { method: 'PATCH', body: { isCompleted: completed } }),
    onSuccess: (plan) => {
      client.setQueryData(['plan', id], plan)
      client.invalidateQueries({ queryKey: ['plans'] })
    },
  })
  const remove = useMutation({
    mutationFn: () => api(`/plans/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setConfirm(false)
      client.invalidateQueries({ queryKey: ['plans'] })
      router.push('/plans')
    },
  })
  if (id)
    return (
      <>
        <Link className="back-link" href="/plans">
          <ArrowLeft size={16} /> All support plans
        </Link>
        <PageHeading
          title="My Support Plan"
          action={
            single.data && (
              <Button variant="secondary" onClick={() => setConfirm(true)}>
                <Trash2 size={16} /> Delete plan
              </Button>
            )
          }
        />
        {single.isPending ? (
          <Skeleton />
        ) : single.error || !single.data ? (
          <LoadError error={single.error} retry={() => single.refetch()} />
        ) : (
          <>
            <PlanContent
              plan={single.data}
              busy={toggle.isPending}
              toggle={(step, completed) => toggle.mutate({ step, completed })}
            />
            {toggle.error && <LoadError error={toggle.error} />}
          </>
        )}
        {confirm && (
          <Modal
            title="Delete this support plan?"
            description="Your checklist and saved progress will be removed."
            close={() => {
              setConfirm(false)
              remove.reset()
            }}
          >
            <div className="stack">
              {remove.error && <LoadError error={remove.error} />}
              <div className="form-actions">
                <Button variant="secondary" onClick={() => setConfirm(false)}>
                  Cancel
                </Button>
                <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>
                  Delete plan
                </Button>
              </div>
            </div>
          </Modal>
        )}
      </>
    )
  return (
    <>
      <PageHeading
        title="My Support Plan"
        description="Keep track of your saved roadmaps and the steps you’ve completed."
        action={
          <Button asChild>
            <Link href="/assistant">
              <Sparkles size={16} /> Open assistant
            </Link>
          </Button>
        }
      />
      {list.isPending ? (
        <Skeleton />
      ) : list.error ? (
        <LoadError error={list.error} retry={() => list.refetch()} />
      ) : !list.data?.length ? (
        <section className="panel">
          <Empty
            title="No saved support plans"
            detail="Describe your situation to the AI Support Assistant to generate a plan with verified next steps."
            icon={MapPinned}
            action={
              <Button asChild variant="secondary">
                <Link href="/assistant">
                  Start with the assistant <ArrowRight size={16} />
                </Link>
              </Button>
            }
          />
        </section>
      ) : (
        <div className="resources-grid">
          {list.data.map((plan) => (
            <Link href={`/plans/${plan.id}`} className="panel resource-card" key={plan.id}>
              <div className="resource-card-top">
                <span className="category-icon tone-academic">
                  <MapPinned size={21} />
                </span>
              </div>
              <h2>{plan.title}</h2>
              <p>{plan.summary}</p>
              <div className="card-footer">
                <span>
                  {plan.steps.filter((step) => step.isCompleted).length} of {plan.steps.length} steps
                  complete
                </span>
                <ArrowRight size={17} />
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}
