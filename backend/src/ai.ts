import { z } from 'zod'
import { category, identifier, env, HttpError } from './config.js'

export const citation = z.object({
  sourceId: z.string().regex(/^S\d+$/),
  documentId: identifier,
  documentTitle: z.string().min(1).max(200),
  pageNumber: z.number().int().positive().nullable().optional(),
  sectionHeading: z.string().max(200).nullable().optional(),
  excerpt: z.string().min(1).max(1600),
})
export const concern = z.object({ category, description: z.string().max(700) })
export const concerns = z.object({
  concerns: z.array(concern).max(6),
  primaryConcern: category.nullable(),
  clarificationRequired: z.boolean(),
})
export const answer = z.object({
  answer: z.string().min(1).max(9000),
  concerns: z.array(concern).max(6),
  clarificationRequired: z.boolean(),
  citations: z.array(citation).max(15),
  resourceIds: z.array(identifier).max(10),
  nextSteps: z.array(z.string().max(600)).max(8),
  insufficientEvidence: z.boolean(),
  urgent: z.boolean(),
})
export const step = z.object({
  title: z.string().min(1).max(200),
  description: z.string().min(1).max(1200),
  category,
  resourceId: identifier,
  actions: z.array(z.string().min(1).max(500)).min(1).max(6),
  sourceReferences: z.array(citation).min(1).max(8),
})
export const roadmap = z.object({
  title: z.string().min(1).max(200),
  summary: z.string().min(1).max(1200),
  steps: z.array(step).min(1).max(8),
})
export const questionBody = z
  .object({
    question: z.string().trim().min(3).max(2500),
    history: z
      .array(z.object({ question: z.string().max(2500), answer: z.string().max(9000) }))
      .max(4)
      .optional(),
    categories: z.array(category).max(6).optional(),
  })
  .strict()
export const immediateSafety = (text: string) =>
  /\b(?:kill myself|end my life|take my own life|want to die|going to die by suicide|going to hurt myself|going to harm myself|cut myself|overdose on|immediate danger|suicidal)\b/i.test(
    text,
  )
export const safetyAnswer = {
  answer:
    'I’m sorry things feel this difficult. If you may harm yourself or are in immediate danger, contact local emergency services now or go to the nearest emergency department. If you can, ask someone you trust to stay with you while you get help.',
  concerns: [],
  clarificationRequired: false,
  citations: [],
  resourceIds: [],
  nextSteps: [],
  insufficientEvidence: false,
  urgent: true,
}

export async function callAI<T>(
  path: string,
  body: unknown,
  schema: z.ZodType<T>,
  timeout = 45_000,
): Promise<T> {
  let response: Response
  try {
    response = await fetch(new URL(`/ai/${path}`, env.AI_SERVICE_URL), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CampusCare-Service': env.AI_SERVICE_KEY },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    })
  } catch {
    throw new HttpError(
      503,
      'AI_UNAVAILABLE',
      'The AI service could not respond. Try again or browse Support Resources.',
    )
  }
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const known: Record<string, string> = {
      AI_CONFIGURATION:
        'The AI service needs a configured OpenAI API key. Support Resources and Eligibility Checker are still available.',
      AI_LIMIT: 'The AI provider is rate limited. Try again in a minute.',
      AI_UNAVAILABLE: 'The AI provider did not respond. Try again or browse Support Resources.',
      NO_EVIDENCE:
        'There is not enough verified policy evidence to generate a support plan. Try adding details or browse Support Resources.',
      DOCUMENT_TEXT:
        'This file has no extractable text or could not be read. Scanned PDFs require a text version.',
      DOCUMENT_LIMIT:
        'The file contains too much text to index. Try splitting it into smaller documents.',
      SCOPE: 'These sources are no longer available. Refresh and select indexed sources.',
      INDEX_BUSY: 'This document is already indexing. Check its status before retrying.',
    }
    const code = payload?.detail?.code
    if (typeof code === 'string' && known[code]) throw new HttpError(response.status, code, known[code])
    throw new HttpError(
      502,
      'AI_UNAVAILABLE',
      'The AI service could not complete that request. Try again.',
    )
  }
  const parsed = schema.safeParse(payload)
  if (!parsed.success)
    throw new HttpError(502, 'AI_RESPONSE', 'The AI response could not be validated. Try again.')
  return parsed.data
}
