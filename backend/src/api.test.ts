import assert from 'node:assert/strict'
import { createHash, createHmac, randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { tokenHash } from './auth.js'
import { db, env } from './config.js'

const enabled = process.env.RUN_API_INTEGRATION === '1'
const origin = process.env.TEST_WEB_ORIGIN || 'http://localhost:3000'
const root = process.env.TEST_API_URL || 'http://127.0.0.1:4000'
const headers = { 'X-CampusCare-Request': '1', Origin: origin, 'Content-Type': 'application/json' }

type Payload = { data?: unknown; error?: { code: string } }
async function request(path: string, method = 'GET', cookie = '', body?: unknown) {
  const response = await fetch(root + '/api' + path, {
    method,
    headers: { ...headers, ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const payload = (await response.json()) as Payload
  return { response, payload }
}
async function login(account: 'STUDENT' | 'STUDENT_2' | 'ADMIN') {
  const email =
    process.env[`DEMO_${account}_EMAIL`] ||
    `${account === 'STUDENT_2' ? 'student2' : account.toLowerCase()}@campuscare.example`
  const { response, payload } = await request('/auth/login', 'POST', '', {
    email,
    password: process.env[`DEMO_${account}_PASSWORD`],
  })
  assert.equal(response.status, 200, JSON.stringify(payload))
  const setCookie = response.headers.get('set-cookie')!
  assert.match(setCookie, /HttpOnly/i)
  if (env.PREVIEW_PARTITIONED_SESSION === '1') {
    assert.match(setCookie, /SameSite=None/i)
    assert.match(setCookie, /Partitioned/i)
  } else {
    assert.match(setCookie, /SameSite=Lax/i)
  }
  assert.match(setCookie, /Secure/i)
  return { cookie: setCookie.split(';', 1)[0]!, userId: (payload.data as { id: string }).id }
}
let student: Awaited<ReturnType<typeof login>>
let other: Awaited<ReturnType<typeof login>>
let admin: Awaited<ReturnType<typeof login>>
before(async () => {
  if (!enabled) return
  student = await login('STUDENT')
  other = await login('STUDENT_2')
  admin = await login('ADMIN')
})
after(async () => {
  if (!enabled || !student || !other || !admin) return
  await Promise.all([student, other, admin].map(({ cookie }) => request('/auth/logout', 'POST', cookie)))
  await db.$disconnect()
})
test(
  'rejects anonymous, incorrect-password, cross-origin and forbidden access',
  { skip: !enabled },
  async () => {
    assert.equal((await request('/resources')).response.status, 401)
    assert.equal(
      (
        await request('/auth/login', 'POST', '', {
          email: 'student@campuscare.example',
          password: 'incorrect',
        })
      ).response.status,
      401,
    )
    assert.equal((await request('/admin/documents', 'GET', student.cookie)).response.status, 403)
    const forbidden = await fetch(root + '/api/auth/logout', {
      method: 'POST',
      headers: { ...headers, Origin: 'https://unauthorised.example', Cookie: student.cookie },
    })
    assert.equal(forbidden.status, 403)
    const token = 'a'.repeat(64)
    const expired = await db.session.create({
      data: { userId: student.userId, tokenHash: tokenHash(token), expiresAt: new Date(0) },
    })
    try {
      assert.equal(
        (await request('/auth/me', 'GET', `campuscare_session=${token}`)).response.status,
        401,
      )
    } finally {
      await db.session.delete({ where: { id: expired.id } })
    }
  },
)
test(
  'isolates student notes and checks publication across policy and eligibility views',
  { skip: !enabled, timeout: 130_000 },
  async () => {
    const text = `Private copyrighted-free test notes ${randomUUID()}`
    const response = await request('/sources/text', 'POST', other.cookie, { title: 'Test source', text })
    assert.equal(response.response.status, 201)
    const { id, indexingStatus } = response.payload.data as { id: string; indexingStatus: string }
    try {
      assert.ok(['COMPLETED', 'FAILED'].includes(indexingStatus))
      assert.equal((await request(`/sources/${id}`, 'GET', student.cookie)).response.status, 404)
      assert.equal(
        (await request(`/documents/${id}/preview`, 'GET', student.cookie)).response.status,
        404,
      )
      assert.equal((await request(`/documents/${id}/preview`, 'GET', admin.cookie)).response.status, 404)
      assert.equal((await request(`/sources/${id}`, 'DELETE', student.cookie)).response.status, 404)
      assert.equal(
        (
          await request('/sources/query', 'POST', student.cookie, {
            question: 'What is in the notes?',
            documentIds: [id],
          })
        ).response.status,
        404,
      )
      const original = await request(`/sources/${id}/preview`, 'GET', other.cookie)
      assert.equal(original.response.status, 200)
      if (env.PREVIEW_STORAGE_DIR) {
        const url = (original.payload.data as { url: string }).url
        const mine = await fetch(root + url, { headers: { Cookie: other.cookie } })
        assert.equal(await mine.text(), text)
        assert.equal((await fetch(root + url, { headers: { Cookie: student.cookie } })).status, 404)
      }
    } finally {
      assert.equal((await request(`/sources/${id}`, 'DELETE', other.cookie)).response.status, 200)
    }
    const policy = 'financial_assistance_policy'
    const scheme = 'emergency-financial-assistance'
    assert.equal(
      (await request(`/eligibility/schemes/${scheme}`, 'GET', student.cookie)).response.status,
      200,
    )
    try {
      assert.equal(
        (await request(`/admin/documents/${policy}`, 'PATCH', admin.cookie, { isPublished: false }))
          .response.status,
        200,
      )
      assert.equal(
        (await request(`/documents/${policy}/preview`, 'GET', student.cookie)).response.status,
        404,
      )
      assert.equal(
        (await request(`/eligibility/schemes/${scheme}`, 'GET', student.cookie)).response.status,
        409,
      )
    } finally {
      await request(`/admin/documents/${policy}`, 'PATCH', admin.cookie, { isPublished: true })
    }
  },
)
test(
  'validates signed plan drafts, persists progress and isolates plans by owner',
  { skip: !enabled },
  async () => {
    const planId = randomUUID()
    const documentId = randomUUID()
    const resourceId = 'emergency-aid'
    const excerpt = 'Contact Financial Aid for the hardship review form.'
    const original = 'A generated test policy ' + documentId
    await db.document.create({
      data: {
        id: documentId,
        title: 'Fixture policy',
        originalFileName: 'fixture.txt',
        collection: 'UNIVERSITY',
        category: 'financial',
        storageBucket: 'integration',
        storagePath: documentId + '/fixture.txt',
        mimeType: 'text/plain',
        fileSize: original.length,
        contentHash: createHash('sha256').update(original).digest('hex'),
        indexingStatus: 'COMPLETED',
        isPublished: true,
        resources: { create: { resourceId } },
      },
    })
    try {
      const draft = {
        id: planId,
        userId: student.userId,
        expires: Date.now() + 60_000,
        plan: {
          title: 'Integration validation',
          summary: 'Find support',
          steps: [
            {
              title: 'Check emergency aid',
              description: 'Contact the office.',
              category: 'financial',
              resourceId,
              actions: ['Request a form'],
              sourceReferences: [
                { sourceId: 'S1', documentId, documentTitle: 'Fixture policy', excerpt },
              ],
            },
          ],
        },
      }
      const body = Buffer.from(JSON.stringify(draft)).toString('base64url')
      const token =
        body +
        '.' +
        createHmac('sha256', env.SESSION_SECRET)
          .update('campuscare:draft:' + body)
          .digest('base64url')
      assert.equal((await request('/plans', 'POST', other.cookie, { token })).response.status, 400)
      assert.equal(
        (await request('/plans', 'POST', student.cookie, { token: token + 'X' })).response.status,
        400,
      )
      const saved = await request('/plans', 'POST', student.cookie, { token })
      assert.equal(saved.response.status, 201, JSON.stringify(saved.payload))
      assert.equal((await request('/plans', 'POST', student.cookie, { token })).response.status, 200)
      const step = (saved.payload.data as { steps: { id: string }[] }).steps[0]!
      const update = `/plans/${planId}/steps/${step.id}`
      assert.equal((await request(`/plans/${planId}`, 'GET', other.cookie)).response.status, 404)
      assert.equal(
        (await request(update, 'PATCH', other.cookie, { isCompleted: true })).response.status,
        404,
      )
      assert.equal(
        (await request(update, 'PATCH', student.cookie, { isCompleted: true })).response.status,
        200,
      )
      const progress = (await request(`/plans/${planId}`, 'GET', student.cookie)).payload.data as {
        steps: { isCompleted: boolean }[]
      }
      assert.equal(progress.steps[0]?.isCompleted, true)
      assert.equal((await request(`/plans/${planId}`, 'DELETE', student.cookie)).response.status, 200)
    } finally {
      await db.supportPlan.deleteMany({ where: { id: planId } })
      await db.document.deleteMany({ where: { id: documentId } })
    }
  },
)
test('the resource lifecycle updates student visibility', { skip: !enabled }, async () => {
  const created = await request('/admin/resources', 'POST', admin.cookie, {
    title: 'Test student workshop ' + randomUUID(),
    description: 'Temporary integration fixture',
    category: 'academic',
    departmentId: 'academic-success',
    eligibility: 'Current students',
    applicationProcedure: ['Contact the office'],
    requiredDocuments: [],
    documentIds: ['academic_support_handbook'],
    isActive: true,
  })
  assert.equal(created.response.status, 201)
  const { id } = created.payload.data as { id: string }
  try {
    assert.equal((await request(`/resources/${id}`, 'GET', student.cookie)).response.status, 200)
    assert.equal((await request(`/admin/resources/${id}`, 'DELETE', admin.cookie)).response.status, 200)
    assert.equal((await request(`/resources/${id}`, 'GET', student.cookie)).response.status, 404)
  } finally {
    await db.resource.delete({ where: { id } })
  }
})

test(
  'admin can upload a private policy and maintain a published eligibility questionnaire',
  { skip: !enabled, timeout: 130_000 },
  async () => {
    const title = 'Policy fixture ' + randomUUID()
    const upload = new FormData()
    upload.set(
      'file',
      new Blob([title + '\n\nAn application must include written proof.'], { type: 'text/plain' }),
      'fixture.txt',
    )
    upload.set('title', title)
    upload.set('category', 'financial')
    const result = await fetch(root + '/api/admin/documents/upload', {
      method: 'POST',
      headers: { Origin: origin, 'X-CampusCare-Request': '1', Cookie: admin.cookie },
      body: upload,
    })
    assert.equal(result.status, 201)
    const { id: documentId } = ((await result.json()) as { data: { id: string } }).data
    let schemeId: string | undefined
    try {
      assert.equal(
        (await request(`/documents/${documentId}/preview`, 'GET', student.cookie)).response.status,
        404,
      )
      assert.equal(
        (await request(`/documents/${documentId}/preview`, 'GET', admin.cookie)).response.status,
        200,
      )
      assert.equal(
        (await request(`/admin/documents/${documentId}`, 'PATCH', admin.cookie, { isPublished: true }))
          .response.status,
        200,
      )
      const question = {
        id: 'proof',
        question: 'Do you have written proof?',
        inputType: 'boolean',
        options: [],
        isRequired: true,
      }
      const rule = {
        questionId: 'proof',
        operator: 'equals',
        expectedValue: true,
        explanation: 'Written proof',
        ruleType: 'condition',
      }
      const created = await request('/admin/eligibility', 'POST', admin.cookie, {
        title,
        description: 'Test questionnaire',
        resourceId: 'emergency-aid',
        policyDocumentId: documentId,
        isActive: true,
        questions: [question],
        rules: [rule],
      })
      assert.equal(created.response.status, 201, JSON.stringify(created.payload))
      const scheme = created.payload.data as {
        id: string
        questions: { id: string }[]
        rules: { id: string }[]
      }
      schemeId = scheme.id
      const proof = scheme.questions[0]!
      const amended = await request(
        `/admin/eligibility/${schemeId}/questions/${proof.id}`,
        'PATCH',
        admin.cookie,
        { question: 'Can you provide written proof?' },
      )
      assert.equal(amended.response.status, 200, JSON.stringify(amended.payload))
      assert.equal((amended.payload.data as { questions: { id: string }[] }).questions[0]?.id, proof.id)
      const checked = await request(`/eligibility/schemes/${schemeId}/check`, 'POST', student.cookie, {
        answers: { [proof.id]: true },
      })
      assert.equal(checked.response.status, 200)
      assert.equal((checked.payload.data as { outcome: string }).outcome, 'POTENTIALLY_ELIGIBLE')
    } finally {
      if (schemeId) await db.eligibilityScheme.delete({ where: { id: schemeId } })
      await request(`/admin/documents/${documentId}`, 'DELETE', admin.cookie)
    }
  },
)
