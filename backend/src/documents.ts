import { createHash, randomUUID } from 'node:crypto'
import { extname } from 'node:path'
import { Router, type Request } from 'express'
import multer from 'multer'
import { z } from 'zod'
import type { Collection, Prisma } from '@prisma/client'
import { callAI, answer, questionBody, immediateSafety, safetyAnswer } from './ai.js'
import { internal, role, userRateLimit } from './auth.js'
import { category, db, env, HttpError, identifier, missing, send, stringParam } from './config.js'
import { storage } from './storage.js'

const maximumSize = env.MAX_UPLOAD_SIZE_MB * 1024 * 1024
const polymorphicFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maximumSize, files: 1, fields: 4, parts: 6, fieldSize: 2048 },
}).single('file')
const metadata = z
  .object({
    title: z.string().trim().min(1).max(180).optional(),
    category: category.optional(),
    departmentId: identifier.optional(),
    effectiveDate: z.string().date().optional(),
  })
  .strict()
const parsedText = z
  .object({ title: z.string().trim().min(1).max(180), text: z.string().trim().min(1).max(120_000) })
  .strict()
const runningLimit = userRateLimit(8)
const docxMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const mimeTypes = { '.pdf': 'application/pdf', '.docx': docxMime, '.txt': 'text/plain' } as const
const seek = (file: Buffer, start: string) => file.subarray(0, start.length).toString('latin1') === start
export function validUpload(original: string, bytes: Buffer) {
  const ext = extname(original).toLowerCase() as keyof typeof mimeTypes
  const valid =
    ext === '.pdf'
      ? seek(bytes, '%PDF-')
      : ext === '.docx'
        ? seek(bytes, 'PK\x03\x04') &&
          bytes.includes(Buffer.from('word/document.xml')) &&
          bytes.includes(Buffer.from('[Content_Types].xml'))
        : ext === '.txt' && !bytes.includes(0) && !new TextDecoder().decode(bytes).includes('\uFFFD')
  if (!valid || !bytes.length)
    throw new HttpError(400, 'FILE_TYPE', 'Choose a valid text-searchable PDF, DOCX, or UTF-8 TXT file.')
  if (bytes.length > maximumSize)
    throw new HttpError(413, 'FILE_SIZE', `Choose a file of ${env.MAX_UPLOAD_SIZE_MB} MB or less.`)
  return { ext, mime: mimeTypes[ext] }
}
const safeName = (name: string, ext: string) => {
  const base = name.split(/[\\/]/).at(-1) || 'document'
  return (
    base
      .slice(0, Math.max(0, base.length - ext.length))
      .replace(/[^\p{L}\p{N} ._-]/gu, '_')
      .slice(0, 155) + ext
  )
}
const documentSelect = {
  id: true,
  title: true,
  originalFileName: true,
  category: true,
  departmentId: true,
  mimeType: true,
  fileSize: true,
  pageCount: true,
  indexingStatus: true,
  indexingError: true,
  isPublished: true,
  deleting: true,
  effectiveDate: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { chunks: true } },
} satisfies Prisma.DocumentSelect
const collectionFor = (req: Request): Collection =>
  req.user!.role === 'ADMIN' ? 'UNIVERSITY' : 'PERSONAL'
const owned = (req: Request): Prisma.DocumentWhereInput => ({
  collection: collectionFor(req),
  ownerId: req.user!.role === 'STUDENT' ? req.user!.id : null,
})
const permitted = (req: Request): Prisma.DocumentWhereInput[] =>
  req.user!.role === 'ADMIN'
    ? [{ collection: 'UNIVERSITY' }]
    : [
        { collection: 'UNIVERSITY', isPublished: true },
        { collection: 'PERSONAL', ownerId: req.user!.id },
      ]
export async function saveDocument(input: {
  id?: string
  title: string
  original: string
  bytes: Buffer
  collection: Collection
  ownerId?: string
  category?: string
  departmentId?: string
  effectiveDate?: string
  published?: boolean
}) {
  const { ext, mime } = validUpload(input.original, input.bytes)
  const contentHash = createHash('sha256').update(input.bytes).digest('hex')
  const id = input.id || randomUUID()
  const storageBucket =
    input.collection === 'PERSONAL' ? env.PERSONAL_STORAGE_BUCKET : env.UNIVERSITY_STORAGE_BUCKET
  const storagePath = [input.ownerId, id, contentHash + ext].filter(Boolean).join('/')
  const key = { storageBucket, storagePath }
  const duplicateKey = {
    collection: input.collection,
    ownerId: input.ownerId ?? null,
    contentHash,
    deleting: false,
  }
  const existing = input.id ? await db.document.findUnique({ where: { id } }) : null
  if (!input.id) {
    const duplicate = await db.document.findFirst({ where: duplicateKey })
    if (duplicate) return duplicate
  }
  if (existing?.contentHash === contentHash && !existing.deleting) {
    await storage.put(key, input.bytes, mime)
    return existing
  }
  if (existing)
    throw new HttpError(
      409,
      'DOCUMENT_VERSION',
      'This policy ID already exists with different contents. Upload the new version separately and review its eligibility rules.',
    )
  await storage.put(key, input.bytes, mime)
  try {
    return await db.document.create({
      data: {
        id,
        ...key,
        title: input.title,
        originalFileName: safeName(input.original, ext),
        collection: input.collection,
        ownerId: input.ownerId,
        category: input.category,
        departmentId: input.departmentId,
        effectiveDate: input.effectiveDate ? new Date(input.effectiveDate) : null,
        fileSize: input.bytes.length,
        mimeType: mime,
        contentHash,
        isPublished: input.published ?? false,
      },
    })
  } catch (error) {
    if (!input.id) {
      await storage.remove(key).catch(() => console.error('Document upload cleanup failed'))
      if ((error as { code?: string }).code === 'P2002') {
        const duplicate = await db.document.findFirst({ where: duplicateKey })
        if (duplicate) return duplicate
      }
    }
    throw error
  }
}
const indexingResult = z.object({
  status: z.literal('COMPLETED'),
  chunks: z.number().int().nonnegative(),
})
export async function indexDocument(id: string) {
  try {
    return await callAI('index', { documentId: id }, indexingResult, 115_000)
  } catch (error) {
    if (error instanceof HttpError && error.code !== 'INDEX_BUSY') {
      await db.document.updateMany({
        where: { id, indexingStatus: 'PENDING' },
        data: { indexingStatus: 'FAILED', indexingError: error.message },
      })
    }
    throw error
  }
}
async function processDocument(req: Request, id: string) {
  if (!(await db.document.findFirst({ where: { id, ...owned(req), deleting: false } }))) throw missing()
  await indexDocument(id).catch((error) => {
    if (!(error instanceof HttpError)) throw error
  })
  const document = await db.document.findFirst({
    where: { id, ...owned(req), deleting: false },
    select: documentSelect,
  })
  if (!document) throw missing()
  return document
}
async function removeDocument(req: Request) {
  const id = stringParam(req)
  const document = await db.document.findFirst({ where: { id, ...owned(req) } })
  if (!document) throw missing()
  await db.document.updateMany({
    where: { id, ...owned(req) },
    data: { deleting: true, isPublished: false },
  })
  await storage.remove(document).catch(() => {
    throw new HttpError(
      503,
      'DELETE_RETRY',
      'The source was hidden. Retry deletion to finish removing the original file.',
    )
  })
  await db.document.deleteMany({ where: { id, ...owned(req), deleting: true } })
}
async function download(req: Request, id: string) {
  const document = await db.document.findFirst({ where: { id, deleting: false, OR: permitted(req) } })
  if (!document) throw missing()
  return document
}
async function uploaded(req: Request) {
  if (!req.file) throw new HttpError(400, 'FILE_REQUIRED', 'Select a document first.')
  const details = metadata.parse(req.body)
  const collection = collectionFor(req)
  if (collection === 'PERSONAL' && (details.category || details.departmentId || details.effectiveDate))
    throw new HttpError(400, 'VALIDATION', 'Personal sources only accept a title.')
  const document = await saveDocument({
    ...details,
    collection,
    ownerId: collection === 'PERSONAL' ? req.user!.id : undefined,
    title:
      details.title || safeName(req.file.originalname, extname(req.file.originalname)).slice(0, 180),
    original: req.file.originalname,
    bytes: req.file.buffer,
  })
  return await processDocument(req, document.id)
}
export const documents = Router()
documents.get('/:id/preview', async (req, res) =>
  send(res, { url: await storage.preview(await download(req, stringParam(req))) }),
)
documents.get('/:id/file', async (req, res) => {
  if (!env.PREVIEW_STORAGE_DIR) throw missing()
  const document = await download(req, stringParam(req))
  const data = await storage.bytes(document)
  res.attachment(document.originalFileName).type(document.mimeType).send(data)
})
export const internalDocuments = Router()
internalDocuments.use(internal)
internalDocuments.get('/:id', async (req, res) => {
  const document = await db.document.findFirst({
    where: {
      id: stringParam(req),
      deleting: false,
      indexingStatus: 'PROCESSING',
      indexingAttempt: identifier.parse(req.get('X-Index-Attempt')),
    },
  })
  if (!document) throw missing()
  res.type(document.mimeType).send(await storage.bytes(document))
})

export const sources = Router()
sources.use(role('STUDENT'))
sources.get('/', async (req, res) =>
  send(
    res,
    await db.document.findMany({
      where: owned(req),
      select: documentSelect,
      orderBy: { createdAt: 'desc' },
    }),
  ),
)
sources.post('/upload', runningLimit, polymorphicFile, async (req, res) =>
  send(res, await uploaded(req), 201),
)
sources.post('/text', runningLimit, async (req, res) => {
  const { title, text } = parsedText.parse(req.body)
  const document = await saveDocument({
    title,
    original: 'pasted-notes.txt',
    bytes: Buffer.from(text),
    collection: 'PERSONAL',
    ownerId: req.user!.id,
  })
  send(res, await processDocument(req, document.id), 201)
})
sources.post('/query', runningLimit, async (req, res) => {
  const { documentIds, ...query } = questionBody
    .extend({ documentIds: z.array(identifier).min(1).max(20) })
    .parse(req.body)
  const ids = [...new Set(documentIds)]
  const count = await db.document.count({
    where: { id: { in: ids }, ...owned(req), deleting: false, indexingStatus: 'COMPLETED' },
  })
  if (count !== ids.length) throw missing()
  if (immediateSafety(query.question)) {
    send(res, safetyAnswer)
    return
  }
  send(
    res,
    await callAI(
      'query',
      { ...query, userId: req.user!.id, collection: 'PERSONAL', documentIds: ids },
      answer,
    ),
  )
})
sources.get('/:id', async (req, res) => {
  const document = await db.document.findFirst({
    where: { id: stringParam(req), ...owned(req) },
    select: documentSelect,
  })
  if (!document) throw missing()
  send(res, document)
})
sources.get('/:id/preview', async (req, res) => {
  const document = await db.document.findFirst({
    where: { id: stringParam(req), ...owned(req), deleting: false },
  })
  if (!document) throw missing()
  send(res, { url: await storage.preview(document) })
})
sources.post('/:id/reindex', runningLimit, async (req, res) =>
  send(res, await processDocument(req, stringParam(req))),
)
sources.delete('/:id', async (req, res) => {
  await removeDocument(req)
  send(res, true)
})

export const adminDocuments = Router()
adminDocuments.get('/', async (_req, res) =>
  send(
    res,
    await db.document.findMany({
      where: { collection: 'UNIVERSITY' },
      select: documentSelect,
      orderBy: { createdAt: 'desc' },
    }),
  ),
)
adminDocuments.post('/upload', runningLimit, polymorphicFile, async (req, res) =>
  send(res, await uploaded(req), 201),
)
adminDocuments.post('/:id/index', runningLimit, async (req, res) =>
  send(res, await processDocument(req, stringParam(req))),
)
adminDocuments.patch('/:id', async (req, res) => {
  const { effectiveDate, ...data } = metadata
    .extend({
      isPublished: z.boolean().optional(),
      category: category.nullish(),
      departmentId: identifier.nullish(),
      effectiveDate: z.string().date().nullish(),
    })
    .parse(req.body)
  const change = await db.document.updateMany({
    where: { id: stringParam(req), collection: 'UNIVERSITY', deleting: false },
    data: { ...data, effectiveDate: effectiveDate ? new Date(effectiveDate) : effectiveDate },
  })
  if (!change.count) throw missing()
  send(res, true)
})
adminDocuments.delete('/:id', async (req, res) => {
  await removeDocument(req)
  send(res, true)
})
