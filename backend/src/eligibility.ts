import { Router } from 'express'
import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { db, HttpError, identifier, missing, send, stringParam, unavailablePolicy } from './config.js'
import { policyActive, resourceActive } from './resources.js'
import { internal } from './auth.js'

const scalar = z.union([z.boolean(), z.number().finite(), z.string().trim().min(1).max(180)])
const operator = z.enum(['equals', 'not_equals', 'in', 'greater_than_or_equal', 'less_than_or_equal'])
const inputType = z.enum(['boolean', 'number', 'select'])
type Scalar = z.infer<typeof scalar>
type Question = {
  id: string
  question: string
  inputType: string
  options: unknown
  isRequired: boolean
}
type Rule = {
  questionId: string
  operator: string
  expectedValue: unknown
  explanation: string
  ruleType: string
}
const answerSet = z.record(identifier, scalar)
export function evaluate(questions: Question[], rules: Rule[], answers: Record<string, Scalar>) {
  const satisfied: string[] = []
  const unsatisfied: string[] = []
  const missingInfo: string[] = []
  const knownQuestions = new Map(questions.map((question) => [question.id, question]))
  if (Object.keys(answers).some((id) => !knownQuestions.has(id)))
    throw new HttpError(400, 'ANSWERS', 'An answer does not match this questionnaire.')
  for (const question of questions) {
    const value = answers[question.id]
    if (value === undefined) {
      if (question.isRequired) missingInfo.push(question.question)
      continue
    }
    if (!compatible(question, value))
      throw new HttpError(400, 'ANSWERS', 'An answer does not match its question type.')
  }
  for (const rule of rules) {
    const value = answers[rule.questionId]
    if (value === undefined) continue
    const expected = rule.expectedValue
    const match =
      rule.operator === 'equals'
        ? value === expected
        : rule.operator === 'not_equals'
          ? value !== expected
          : rule.operator === 'in'
            ? Array.isArray(expected) && expected.includes(value)
            : rule.operator === 'greater_than_or_equal'
              ? typeof value === 'number' && typeof expected === 'number' && value >= expected
              : rule.operator === 'less_than_or_equal' &&
                typeof value === 'number' &&
                typeof expected === 'number' &&
                value <= expected
    if (match) satisfied.push(rule.explanation)
    else if (rule.ruleType === 'evidence') missingInfo.push(rule.explanation)
    else unsatisfied.push(rule.explanation)
  }
  return {
    outcome: unsatisfied.length
      ? 'CONDITIONS_NOT_MET'
      : missingInfo.length
        ? 'MORE_INFORMATION'
        : 'POTENTIALLY_ELIGIBLE',
    satisfied,
    unsatisfied,
    missing: missingInfo,
  }
}
function compatible(question: Pick<Question, 'inputType' | 'options'>, value: unknown) {
  return question.inputType === 'boolean'
    ? typeof value === 'boolean'
    : question.inputType === 'number'
      ? typeof value === 'number' && Number.isFinite(value)
      : Array.isArray(question.options) && question.options.includes(value)
}
const related = {
  resource: { include: { department: true } },
  policyDocument: {
    select: {
      id: true,
      title: true,
      isPublished: true,
      deleting: true,
      contentHash: true,
      collection: true,
      effectiveDate: true,
    },
  },
  questions: { orderBy: { displayOrder: 'asc' } },
  rules: true,
} satisfies Prisma.EligibilitySchemeInclude
type LoadedScheme = Prisma.EligibilitySchemeGetPayload<{ include: typeof related }>
function current(scheme: LoadedScheme) {
  return (
    scheme.policyDocument?.isPublished &&
    !scheme.policyDocument.deleting &&
    scheme.policyDocument.collection === 'UNIVERSITY' &&
    scheme.policyHash === scheme.policyDocument.contentHash &&
    scheme.questions.length > 0 &&
    scheme.rules.length > 0
  )
}
function publicScheme(scheme: LoadedScheme) {
  const { policyHash: _hash, rules: _rules, policyDocument, ...other } = scheme
  return {
    ...other,
    policyDocument: policyDocument
      ? {
          id: policyDocument.id,
          title: policyDocument.title,
          effectiveDate: policyDocument.effectiveDate,
        }
      : null,
  }
}
async function activeScheme(id: string) {
  const scheme = await db.eligibilityScheme.findFirst({
    where: { id, isActive: true, resource: resourceActive },
    include: related,
  })
  if (!scheme) throw missing()
  if (!current(scheme)) throw unavailablePolicy()
  return scheme
}
async function check(id: string, input: unknown) {
  const { answers } = z.object({ answers: answerSet }).strict().parse(input)
  const scheme = await activeScheme(id)
  return {
    ...evaluate(scheme.questions, scheme.rules, answers),
    requiredDocuments: scheme.resource.requiredDocuments,
    applicationProcedure: scheme.resource.applicationProcedure,
    policy: publicScheme(scheme).policyDocument,
  }
}
export const eligibility = Router()
eligibility.get('/schemes', async (_req, res) => {
  const schemes = await db.eligibilityScheme.findMany({
    where: { isActive: true, resource: resourceActive, policyDocument: policyActive },
    include: related,
    orderBy: { title: 'asc' },
  })
  send(res, schemes.filter(current).map(publicScheme))
})
eligibility.get('/schemes/:id', async (req, res) =>
  send(res, publicScheme(await activeScheme(stringParam(req)))),
)
eligibility.post('/schemes/:id/check', async (req, res) =>
  send(res, await check(stringParam(req), req.body)),
)

const questionInput = z
  .object({
    id: identifier,
    question: z.string().trim().min(3).max(240),
    inputType,
    options: z.array(scalar).max(15),
    isRequired: z.boolean(),
  })
  .strict()
const ruleInput = z
  .object({
    id: identifier.optional(),
    questionId: identifier,
    operator,
    expectedValue: z.union([scalar, z.array(scalar).min(1).max(15)]),
    explanation: z.string().trim().min(3).max(240),
    ruleType: z.enum(['condition', 'evidence']),
  })
  .strict()
const schemeInput = z
  .object({
    title: z.string().trim().min(3).max(180),
    description: z.string().trim().min(3).max(2500),
    resourceId: identifier,
    policyDocumentId: identifier,
    isActive: z.boolean(),
    questions: z.array(questionInput).min(1).max(15),
    rules: z.array(ruleInput).min(1).max(30),
  })
  .strict()
  .superRefine(({ questions, rules }, context) => {
    const map = new Map(questions.map((item) => [item.id, item]))
    const ruleIds = rules.flatMap((rule) => (rule.id ? [rule.id] : []))
    if (new Set(ruleIds).size !== ruleIds.length)
      context.addIssue({ code: 'custom', message: 'Rule IDs must be unique.', path: ['rules'] })
    if (map.size !== questions.length)
      context.addIssue({ code: 'custom', message: 'Question IDs must be unique.', path: ['questions'] })
    for (const [i, question] of questions.entries()) {
      if (question.inputType === 'select' && !question.options.length)
        context.addIssue({
          code: 'custom',
          message: 'A multiple-choice question needs options.',
          path: ['questions', i],
        })
      if (!rules.some((rule) => rule.questionId === question.id))
        context.addIssue({
          code: 'custom',
          message: 'Each question needs a rule.',
          path: ['questions', i],
        })
    }
    for (const [i, rule] of rules.entries()) {
      const question = map.get(rule.questionId)
      const validValue = (value: unknown) => question && compatible(question, value)
      const valid =
        rule.operator === 'in'
          ? Array.isArray(rule.expectedValue) && rule.expectedValue.every(validValue)
          : validValue(rule.expectedValue) &&
            (!rule.operator.endsWith('than_or_equal') || question?.inputType === 'number')
      if (!valid)
        context.addIssue({
          code: 'custom',
          message: 'Choose a matching question, operator and expected value.',
          path: ['rules', i],
        })
    }
  })
async function writeScheme(input: unknown, id?: string, revision?: Date) {
  const { questions, rules, ...data } = schemeInput.parse(input)
  return await db.$transaction(async (tx) => {
    const policy = await tx.document.findFirst({
      where: { id: data.policyDocumentId, collection: 'UNIVERSITY', deleting: false },
    })
    if (!policy) throw missing()
    if (data.isActive && !policy.isPublished) throw unavailablePolicy()
    if (id && revision) {
      const locked = await tx.eligibilityScheme.updateMany({
        where: { id, updatedAt: revision },
        data: { updatedAt: new Date() },
      })
      if (!locked.count)
        throw new HttpError(
          409,
          'SCHEME_CHANGED',
          'This scheme was edited. Reload the questionnaire and try again.',
        )
    }
    const saved = id
      ? await tx.eligibilityScheme.update({
          where: { id },
          data: { ...data, policyHash: policy.contentHash },
        })
      : await tx.eligibilityScheme.create({ data: { ...data, policyHash: policy.contentHash } })
    const retained = new Set(
      (
        await tx.eligibilityQuestion.findMany({ where: { schemeId: saved.id }, select: { id: true } })
      ).map((question) => question.id),
    )
    const retainedRules = new Set(
      (await tx.eligibilityRule.findMany({ where: { schemeId: saved.id }, select: { id: true } })).map(
        (rule) => rule.id,
      ),
    )
    await tx.eligibilityRule.deleteMany({ where: { schemeId: saved.id } })
    await tx.eligibilityQuestion.deleteMany({
      where: { schemeId: saved.id, id: { notIn: questions.map((question) => question.id) } },
    })
    await tx.eligibilityQuestion.updateMany({
      where: { schemeId: saved.id },
      data: { displayOrder: { increment: 1000 } },
    })
    const questionMap = new Map<string, string>()
    for (const [displayOrder, { id: editorId, ...question }] of questions.entries()) {
      const result = retained.has(editorId)
        ? await tx.eligibilityQuestion.update({
            where: { id: editorId, schemeId: saved.id },
            data: { ...question, displayOrder },
          })
        : await tx.eligibilityQuestion.create({
            data: { ...question, displayOrder, schemeId: saved.id },
          })
      questionMap.set(editorId, result.id)
    }
    await tx.eligibilityRule.createMany({
      data: rules.map(({ id: ruleId, ...rule }) => ({
        ...rule,
        id: ruleId && retainedRules.has(ruleId) ? ruleId : undefined,
        schemeId: saved.id,
        questionId: questionMap.get(rule.questionId)!,
      })),
    })
    return await tx.eligibilityScheme.findUnique({ where: { id: saved.id }, include: related })
  })
}
export const adminEligibility = Router()
adminEligibility.get('/', async (_req, res) =>
  send(res, await db.eligibilityScheme.findMany({ include: related, orderBy: { title: 'asc' } })),
)
adminEligibility.post('/', async (req, res) => send(res, await writeScheme(req.body), 201))
adminEligibility.patch('/:id', async (req, res) =>
  send(res, await writeScheme(req.body, stringParam(req))),
)
adminEligibility.delete('/:id', async (req, res) =>
  send(
    res,
    await db.eligibilityScheme.update({ where: { id: stringParam(req) }, data: { isActive: false } }),
  ),
)
async function editableScheme(id: string) {
  const scheme = await db.eligibilityScheme.findUnique({ where: { id }, include: related })
  if (!scheme) throw missing()
  return scheme
}
function editorPayload(scheme: LoadedScheme) {
  return {
    title: scheme.title,
    description: scheme.description,
    resourceId: scheme.resourceId,
    policyDocumentId: scheme.policyDocumentId,
    isActive: scheme.isActive,
    questions: scheme.questions.map(({ id, question, inputType, options, isRequired }) => ({
      id,
      question,
      inputType,
      options,
      isRequired,
    })),
    rules: scheme.rules.map(({ id, questionId, operator, expectedValue, explanation, ruleType }) => ({
      id,
      questionId,
      operator,
      expectedValue,
      explanation,
      ruleType,
    })),
  }
}
adminEligibility.get('/:id', async (req, res) => send(res, await editableScheme(stringParam(req))))
adminEligibility.get('/:id/questions', async (req, res) =>
  send(res, (await editableScheme(stringParam(req))).questions),
)
adminEligibility.get('/:id/rules', async (req, res) =>
  send(res, (await editableScheme(stringParam(req))).rules),
)
adminEligibility.post('/:id/questions', async (req, res) => {
  const scheme = await editableScheme(stringParam(req))
  const fields = questionInput.omit({ id: true }).extend({
    rules: z
      .array(ruleInput.omit({ id: true, questionId: true }))
      .min(1)
      .max(8),
  })
  const { rules, ...question } = fields.parse(req.body)
  const existing = editorPayload(scheme)
  const id = randomUUID()
  send(
    res,
    await writeScheme(
      {
        ...existing,
        questions: [...existing.questions, { ...question, id }],
        rules: [...existing.rules, ...rules.map((rule) => ({ ...rule, questionId: id }))],
      },
      scheme.id,
      scheme.updatedAt,
    ),
    201,
  )
})
adminEligibility.patch('/:id/questions/:questionId', async (req, res) => {
  const scheme = await editableScheme(stringParam(req))
  const questionId = stringParam(req, 'questionId')
  const details = questionInput.omit({ id: true }).partial().parse(req.body)
  const existing = editorPayload(scheme)
  if (!existing.questions.some((question) => question.id === questionId)) throw missing()
  const questions = existing.questions.map((question) =>
    question.id === questionId ? { ...question, ...details } : question,
  )
  send(res, await writeScheme({ ...existing, questions }, scheme.id, scheme.updatedAt))
})
adminEligibility.delete('/:id/questions/:questionId', async (req, res) => {
  const scheme = await editableScheme(stringParam(req))
  const questionId = stringParam(req, 'questionId')
  const existing = editorPayload(scheme)
  if (!existing.questions.some((question) => question.id === questionId)) throw missing()
  const questions = existing.questions.filter((question) => question.id !== questionId)
  const rules = existing.rules.filter((rule) => rule.questionId !== questionId)
  send(res, await writeScheme({ ...existing, questions, rules }, scheme.id, scheme.updatedAt))
})
adminEligibility.post('/:id/rules', async (req, res) => {
  const scheme = await editableScheme(stringParam(req))
  const details = ruleInput.omit({ id: true }).parse(req.body)
  const existing = editorPayload(scheme)
  send(
    res,
    await writeScheme({ ...existing, rules: [...existing.rules, details] }, scheme.id, scheme.updatedAt),
    201,
  )
})
adminEligibility.patch('/:id/rules/:ruleId', async (req, res) => {
  const scheme = await editableScheme(stringParam(req))
  const ruleId = stringParam(req, 'ruleId')
  const details = ruleInput.omit({ id: true }).partial().parse(req.body)
  const existing = editorPayload(scheme)
  if (!existing.rules.some((rule) => rule.id === ruleId)) throw missing()
  const rules = existing.rules.map((rule) => (rule.id === ruleId ? { ...rule, ...details } : rule))
  send(res, await writeScheme({ ...existing, rules }, scheme.id, scheme.updatedAt))
})
adminEligibility.delete('/:id/rules/:ruleId', async (req, res) => {
  const scheme = await editableScheme(stringParam(req))
  const ruleId = stringParam(req, 'ruleId')
  const existing = editorPayload(scheme)
  if (!existing.rules.some((rule) => rule.id === ruleId)) throw missing()
  const rules = existing.rules.filter((rule) => rule.id !== ruleId)
  send(res, await writeScheme({ ...existing, rules }, scheme.id, scheme.updatedAt))
})
export const internalEligibility = Router()
internalEligibility.use(internal)
internalEligibility.get('/:id', async (req, res) =>
  send(res, publicScheme(await activeScheme(stringParam(req)))),
)
internalEligibility.post('/:id/check', async (req, res) =>
  send(res, await check(stringParam(req), req.body)),
)
