import express from 'express'
import cookieParser from 'cookie-parser'
import helmet from 'helmet'
import {
  db,
  env,
  errorHandler,
  initialiseResponse,
  missing,
  send,
  category,
  identifier,
} from './config.js'
import { authenticate, authentication, csrf, internal, role, userRateLimit } from './auth.js'
import { adminDocuments, documents, internalDocuments, sources } from './documents.js'
import {
  adminDepartments,
  adminResources,
  departments,
  policyActive,
  resourceActive,
  resourceLinks,
  resources,
} from './resources.js'
import { adminEligibility, eligibility, internalEligibility } from './eligibility.js'
import { plans } from './plans.js'
import { answer, callAI, concerns, immediateSafety, questionBody, safetyAnswer } from './ai.js'

const app = express()
app.disable('x-powered-by')
if (env.BACKEND_TRUST_PROXY === '1') app.set('trust proxy', 1)
app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-origin' } }), initialiseResponse)
app.use(express.json({ limit: '290kb' }), cookieParser())
app.get('/health', async (_req, res) => {
  await db.$queryRaw`SELECT 1`
  send(res, { status: 'ok' })
})
app.use('/internal/documents', internalDocuments)
app.use('/internal/eligibility', internalEligibility)
app.get('/internal/catalog', internal, async (req, res) => {
  const filter = category.optional().parse(req.query.category)
  const result = await db.resource.findMany({
    where: {
      ...resourceActive,
      category: filter,
      documents: { some: { document: { ...policyActive, indexingStatus: 'COMPLETED' } } },
    },
    include: {
      documents: { where: { document: { ...policyActive, indexingStatus: 'COMPLETED' } } },
      department: true,
      schemes: { where: { isActive: true, policyDocument: policyActive } },
    },
    take: 60,
  })
  send(
    res,
    result.map((item) => ({
      id: item.id,
      title: item.title,
      category: item.category,
      documentIds: item.documents.map((link) => link.documentId),
      department: { name: item.department.name, email: item.department.email },
      schemes: item.schemes
        .filter(
          (scheme) =>
            scheme.policyDocumentId &&
            item.documents.some((link) => link.documentId === scheme.policyDocumentId),
        )
        .map((scheme) => ({ id: scheme.id, title: scheme.title })),
    })),
  )
})
app.get('/internal/catalog/:id', internal, async (req, res) => {
  const record = await db.resource.findFirst({
    where: { ...resourceActive, id: identifier.parse(req.params.id) },
    include: resourceLinks,
  })
  if (!record) throw missing()
  send(res, record)
})
app.use('/api', csrf)
app.get('/api/health', (_req, res) => send(res, { status: 'ok' }))
app.use('/api/auth', authentication)
app.use('/api', authenticate)
app.use('/api/resources', resources)
app.use('/api/departments', departments)
app.use('/api/documents', documents)
app.use('/api/sources', sources)
app.use('/api/eligibility', role('STUDENT'), eligibility)
app.use('/api/plans', plans)
app.post('/api/assistant/chat', role('STUDENT'), userRateLimit(10), async (req, res) => {
  const input = questionBody.parse(req.body)
  if (immediateSafety(input.question)) {
    send(res, safetyAnswer)
    return
  }
  const result = await callAI(
    'query',
    { ...input, userId: req.user!.id, collection: 'UNIVERSITY' },
    answer,
  )
  const items = await db.resource.findMany({
    where: { ...resourceActive, id: { in: result.resourceIds } },
    include: resourceLinks,
  })
  send(res, {
    ...result,
    resources: result.resourceIds.flatMap((id) => items.find((item) => item.id === id) || []),
  })
})
app.post('/api/assistant/identify-concerns', role('STUDENT'), userRateLimit(8), async (req, res) => {
  const { question } = questionBody.parse(req.body)
  if (immediateSafety(question)) {
    send(res, { concerns: [], primaryConcern: null, clarificationRequired: false, urgent: true })
    return
  }
  send(res, await callAI('concerns', { question }, concerns))
})
app.use('/api/admin', role('ADMIN'))
app.use('/api/admin/documents', adminDocuments)
app.use('/api/admin/resources', adminResources)
app.use('/api/admin/departments', adminDepartments)
app.use('/api/admin/eligibility', adminEligibility)
app.use((_req, _res, next) => next(missing()))
app.use(errorHandler)
const server = app.listen(env.PORT, env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1', () =>
  console.log(`CampusCare API listening on ${env.PORT}`),
)
server.requestTimeout = 130_000
