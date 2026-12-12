import { Router } from 'express'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { category, db, identifier, missing, send, stringParam } from './config.js'

export const resourceActive = {
  isActive: true,
  department: { isActive: true },
} satisfies Prisma.ResourceWhereInput
export const policyActive = {
  collection: 'UNIVERSITY',
  isPublished: true,
  deleting: false,
} satisfies Prisma.DocumentWhereInput
export const policySelect = {
  id: true,
  title: true,
  effectiveDate: true,
  indexingStatus: true,
  mimeType: true,
} satisfies Prisma.DocumentSelect
export const resourceLinks = {
  department: true,
  documents: { where: { document: policyActive }, include: { document: { select: policySelect } } },
  schemes: {
    where: { isActive: true, policyDocument: policyActive },
    select: { id: true, title: true },
  },
} satisfies Prisma.ResourceInclude
export const resources = Router()
resources.get('/', async (req, res) => {
  const input = z
    .object({ category: category.optional(), q: z.string().trim().max(180).optional() })
    .parse(req.query)
  const terms = input.q?.split(/\s+/).filter(Boolean).slice(0, 10) || []
  const where: Prisma.ResourceWhereInput = {
    ...resourceActive,
    category: input.category,
    AND: terms.map((contains) => ({
      OR: [
        { title: { contains, mode: 'insensitive' } },
        { description: { contains, mode: 'insensitive' } },
        { department: { name: { contains, mode: 'insensitive' } } },
      ],
    })),
  }
  send(
    res,
    await db.resource.findMany({ where, include: resourceLinks, orderBy: { title: 'asc' }, take: 100 }),
  )
})
resources.get('/:id', async (req, res) => {
  const record = await db.resource.findFirst({
    where: { id: stringParam(req), ...resourceActive },
    include: resourceLinks,
  })
  if (!record) throw missing()
  send(res, record)
})
export const departments = Router()
departments.get('/', async (_req, res) =>
  send(res, await db.department.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } })),
)
departments.get('/:id', async (req, res) => {
  const record = await db.department.findFirst({ where: { id: stringParam(req), isActive: true } })
  if (!record) throw missing()
  send(res, record)
})
const label = z.string().trim().min(1).max(180)
const description = z.string().trim().min(1).max(2500)
const resourceInput = z
  .object({
    title: label,
    description,
    category,
    departmentId: identifier,
    eligibility: description,
    applicationProcedure: z.array(description).min(1).max(12),
    requiredDocuments: z.array(label).max(12),
    documentIds: z.array(identifier).max(12),
    isActive: z.boolean(),
  })
  .strict()
const departmentInput = z
  .object({
    name: label,
    description,
    email: z.string().email().max(254),
    phone: z.string().trim().max(40),
    location: label,
    workingHours: label,
    isActive: z.boolean(),
  })
  .strict()
const adminResourceLinks = {
  department: true,
  documents: { include: { document: { select: policySelect } } },
  schemes: true,
} satisfies Prisma.ResourceInclude
export const adminResources = Router()
adminResources.get('/', async (_req, res) =>
  send(res, await db.resource.findMany({ include: adminResourceLinks, orderBy: { title: 'asc' } })),
)
adminResources.post('/', async (req, res) => {
  const { documentIds, ...data } = resourceInput.parse(req.body)
  const links = await db.document.findMany({
    where: { id: { in: documentIds }, collection: 'UNIVERSITY', deleting: false },
    select: { id: true },
  })
  if (links.length !== new Set(documentIds).size) throw missing()
  send(
    res,
    await db.resource.create({
      data: { ...data, documents: { create: links.map((d) => ({ documentId: d.id })) } },
    }),
    201,
  )
})
adminResources.patch('/:id', async (req, res) => {
  const { documentIds, ...data } = resourceInput.partial().parse(req.body)
  const links = documentIds
    ? await db.document.findMany({
        where: { id: { in: documentIds }, collection: 'UNIVERSITY', deleting: false },
        select: { id: true },
      })
    : undefined
  if (documentIds && links?.length !== new Set(documentIds).size) throw missing()
  send(
    res,
    await db.resource.update({
      where: { id: stringParam(req) },
      data: {
        ...data,
        documents: links
          ? { deleteMany: {}, create: links.map((d) => ({ documentId: d.id })) }
          : undefined,
      },
    }),
  )
})
adminResources.delete('/:id', async (req, res) =>
  send(res, await db.resource.update({ where: { id: stringParam(req) }, data: { isActive: false } })),
)
export const adminDepartments = Router()
adminDepartments.get('/', async (_req, res) =>
  send(res, await db.department.findMany({ orderBy: { name: 'asc' } })),
)
adminDepartments.post('/', async (req, res) =>
  send(res, await db.department.create({ data: departmentInput.parse(req.body) }), 201),
)
adminDepartments.patch('/:id', async (req, res) =>
  send(
    res,
    await db.department.update({
      where: { id: stringParam(req) },
      data: departmentInput.partial().parse(req.body),
    }),
  ),
)
adminDepartments.delete('/:id', async (req, res) =>
  send(res, await db.department.update({ where: { id: stringParam(req) }, data: { isActive: false } })),
)
