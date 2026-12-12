import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { db, env, HttpError, identifier, missing, send, stringParam } from './config.js'
import { callAI, immediateSafety, questionBody, roadmap } from './ai.js'
import { role, userRateLimit } from './auth.js'
import { policyActive, resourceActive } from './resources.js'

type Roadmap = z.infer<typeof roadmap>
const ordered = { steps: { orderBy: { displayOrder: 'asc' as const } } }
const ttl = 30 * 60_000
const draft = z.object({ id: identifier, userId: identifier, expires: z.number().int(), plan: roadmap })
const signature = (content: string) =>
  createHmac('sha256', env.SESSION_SECRET)
    .update('campuscare:draft:' + content)
    .digest('base64url')
function sign(plan: Roadmap, userId: string) {
  const body = Buffer.from(
    JSON.stringify({ id: randomUUID(), userId, expires: Date.now() + ttl, plan }),
  ).toString('base64url')
  return body + '.' + signature(body)
}
function verify(token: string, userId: string) {
  const [body, provided, extra] = token.split('.')
  const invalid = () =>
    new HttpError(400, 'PLAN_DRAFT', 'This draft has expired or is invalid. Generate a new plan.')
  if (!body || !provided || extra) throw invalid()
  const actual = Buffer.from(provided)
  const expected = Buffer.from(signature(body))
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw invalid()
  let decoded: unknown
  try {
    decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
  } catch {
    throw invalid()
  }
  const result = draft.safeParse(decoded)
  if (!result.success || result.data.userId !== userId || result.data.expires < Date.now())
    throw invalid()
  return result.data
}
async function verifiedPlan(plan: Roadmap) {
  const steps = plan.steps
  const eligible = await db.resource.findMany({
    where: { ...resourceActive, id: { in: steps.map((step) => step.resourceId) } },
    include: { documents: { where: { document: { ...policyActive, indexingStatus: 'COMPLETED' } } } },
  })
  if (
    steps.some((step) => {
      const record = eligible.find((item) => item.id === step.resourceId)
      return (
        !record ||
        record.category !== step.category ||
        step.sourceReferences.some(
          (source) => !record.documents.some((link) => link.documentId === source.documentId),
        )
      )
    })
  )
    throw new HttpError(
      409,
      'PLAN_EVIDENCE',
      'The policy sources for this plan could not be verified. Generate a new plan.',
    )
  return plan
}
export const plans = Router()
plans.use(role('STUDENT'))
plans.post('/generate', userRateLimit(6), async (req, res) => {
  const input = questionBody.parse(req.body)
  if (immediateSafety(input.question))
    throw new HttpError(
      400,
      'URGENT',
      'Find immediate human support in Help & Contacts before creating a plan.',
    )
  const userId = req.user!.id
  const plan = await verifiedPlan(
    await callAI('roadmap', { ...input, userId, collection: 'UNIVERSITY' }, roadmap),
  )
  send(res, { ...plan, token: sign(plan, userId) })
})
plans.post('/', async (req, res) => {
  const { token } = z
    .object({ token: z.string().min(1).max(245_000) })
    .strict()
    .parse(req.body)
  const userId = req.user!.id
  const { id, plan } = verify(token, userId)
  const existing = await db.supportPlan.findFirst({ where: { id, userId }, include: ordered })
  if (existing) {
    send(res, existing)
    return
  }
  await verifiedPlan(plan)
  const { steps, ...details } = plan
  const create = {
    id,
    userId,
    ...details,
    steps: { create: steps.map((step, displayOrder) => ({ ...step, displayOrder })) },
  }
  const saved = await db.supportPlan
    .upsert({ where: { id, userId }, create, update: {}, include: ordered })
    .catch(async (error) => {
      if (error?.code !== 'P2002') throw error
      return await db.supportPlan.findFirstOrThrow({ where: { id, userId }, include: ordered })
    })
  send(res, saved, 201)
})
plans.get('/', async (req, res) =>
  send(
    res,
    await db.supportPlan.findMany({
      where: { userId: req.user!.id },
      include: ordered,
      orderBy: { updatedAt: 'desc' },
    }),
  ),
)
plans.get('/:id', async (req, res) => {
  const saved = await db.supportPlan.findFirst({
    where: { id: stringParam(req), userId: req.user!.id },
    include: ordered,
  })
  if (!saved) throw missing()
  send(res, saved)
})
plans.patch('/:id/steps/:stepId', async (req, res) => {
  const { isCompleted } = z.object({ isCompleted: z.boolean() }).strict().parse(req.body)
  const id = stringParam(req)
  const plan = await db.$transaction(async (tx) => {
    const record = await tx.supportPlan.update({
      where: { id, userId: req.user!.id },
      data: { updatedAt: new Date() },
    })
    await tx.supportStep.update({
      where: { id: stringParam(req, 'stepId'), planId: record.id },
      data: { isCompleted, completedAt: isCompleted ? new Date() : null },
    })
    return await tx.supportPlan.findUnique({ where: { id }, include: ordered })
  })
  send(res, plan)
})
plans.delete('/:id', async (req, res) => {
  const deleted = await db.supportPlan.deleteMany({
    where: { id: stringParam(req), userId: req.user!.id },
  })
  if (!deleted.count) throw missing()
  send(res, true)
})
