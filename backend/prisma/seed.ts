import { readFile } from 'node:fs/promises'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { db } from '../src/config.js'
import { saveDocument } from '../src/documents.js'
import type { Department, Resource, Prisma } from '@prisma/client'

const accounts = [
  {
    key: 'STUDENT',
    id: 'demo-student',
    name: 'Alex Morgan',
    role: 'STUDENT' as const,
    email: 'student@campuscare.example',
  },
  {
    key: 'STUDENT_2',
    id: 'demo-student-two',
    name: 'Jamie Rivera',
    role: 'STUDENT' as const,
    email: 'student2@campuscare.example',
  },
  {
    key: 'ADMIN',
    id: 'demo-admin',
    name: 'Jordan Lee',
    role: 'ADMIN' as const,
    email: 'admin@campuscare.example',
  },
]
type Catalog = {
  departments: Omit<Department, 'isActive'>[]
  policies: {
    id: string
    title: string
    category: string
    departmentId: string
    effectiveDate: string
    file: string
  }[]
  resources: (Omit<Resource, 'createdAt' | 'updatedAt' | 'isActive'> & { policyId: string })[]
  schemes: {
    id: string
    title: string
    description: string
    resourceId: string
    policyDocumentId: string
    questions: {
      id: string
      question: string
      inputType: string
      options: Prisma.InputJsonValue
      isRequired: boolean
      operator: string
      expectedValue: Prisma.InputJsonValue
      explanation: string
      ruleType: string
    }[]
  }[]
}
async function seed() {
  const catalog: Catalog = JSON.parse(
    await readFile(new URL('../../data/catalog.json', import.meta.url), 'utf8'),
  )
  const configuredAccounts = accounts.map((account) => ({
    ...account,
    email: z
      .string()
      .email()
      .parse((process.env[`DEMO_${account.key}_EMAIL`] || account.email).toLowerCase()),
    password: z
      .string({ required_error: `Set DEMO_${account.key}_PASSWORD before seeding.` })
      .min(12)
      .max(72)
      .parse(process.env[`DEMO_${account.key}_PASSWORD`]),
  }))
  for (const { id, name, role, email, password } of configuredAccounts) {
    const passwordHash = await bcrypt.hash(password, 12)
    await db.user.upsert({
      where: { id },
      create: { id, name, role, email, passwordHash },
      update: { email, passwordHash },
    })
  }
  for (const item of catalog.departments)
    await db.department.upsert({ where: { id: item.id }, create: item, update: {} })
  const hash = new Map<string, string>()
  for (const { file, ...policy } of catalog.policies) {
    const bytes = await readFile(new URL(`../../data/university-policies/${file}`, import.meta.url))
    const document = await saveDocument({
      ...policy,
      original: file,
      bytes,
      collection: 'UNIVERSITY',
      published: true,
    })
    hash.set(document.id, document.contentHash)
  }
  for (const { policyId, ...resource } of catalog.resources) {
    await db.resource.upsert({
      where: { id: resource.id },
      create: { ...resource, documents: { create: { documentId: policyId } } },
      update: {},
    })
  }
  for (const { questions, ...scheme } of catalog.schemes) {
    await db.$transaction(async (tx) => {
      if (await tx.eligibilityScheme.findUnique({ where: { id: scheme.id } })) return
      await tx.eligibilityScheme.create({
        data: { ...scheme, policyHash: hash.get(scheme.policyDocumentId) },
      })
      for (const [
        displayOrder,
        { id: localId, operator, expectedValue, explanation, ruleType, ...question },
      ] of questions.entries()) {
        const id = scheme.id + '-' + localId
        await tx.eligibilityQuestion.create({
          data: { ...question, schemeId: scheme.id, id, displayOrder },
        })
        await tx.eligibilityRule.create({
          data: { schemeId: scheme.id, questionId: id, operator, expectedValue, explanation, ruleType },
        })
      }
    })
  }
  console.log(
    `Seeded ${accounts.length} accounts, ${catalog.departments.length} departments, ${catalog.resources.length} resources, ${catalog.policies.length} policies and ${catalog.schemes.length} schemes.`,
  )
}
seed()
  .catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
  .finally(() => db.$disconnect())
