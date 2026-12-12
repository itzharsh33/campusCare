import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright'

const url = process.env.TEST_WEB_URL || 'http://localhost:3000'
const preview = process.env.PREVIEW_TEST === '1'
const noOpenAI = process.env.TEST_WITHOUT_OPENAI === '1'
const screenshots = process.env.TEST_SCREENSHOTS
let browser
before(async () => {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: process.env.CHROMIUM_PATH ? ['--no-sandbox'] : [],
  })
  if (screenshots) await mkdir(screenshots, { recursive: true })
})
after(async () => {
  await browser?.close()
})

async function screenshot(page, filename) {
  if (screenshots) await page.screenshot({ path: resolve(screenshots, filename), fullPage: true })
}
async function login(page, role) {
  await page.goto(url + '/login')
  await page.getByRole('heading', { name: 'Sign in to CampusCare' }).waitFor()
  if (preview) {
    await page.getByRole('button', { name: `Sign in as demo ${role.toLowerCase()}` }).click()
  } else {
    const password = process.env[`DEMO_${role}_PASSWORD`]
    assert.ok(password, `Set DEMO_${role}_PASSWORD for browser testing`)
    await page
      .getByLabel('Email address')
      .fill(process.env[`DEMO_${role}_EMAIL`] || `${role.toLowerCase()}@campuscare.example`)
    await page.getByLabel('Password', { exact: true }).fill(password)
  }
  if (!preview) await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL(role === 'ADMIN' ? '**/admin' : '**/overview')
}

test(
  'student signs in, checks eligibility, opens a policy and navigates mobile layouts',
  { timeout: 90_000 },
  async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(url + '/resources')
    assert.match(page.url(), /\/login$/)
    await screenshot(page, 'login-1440.png')
    await login(page, 'STUDENT')
    await page.getByRole('heading', { name: 'How can we support you today?' }).waitFor()
    await page.getByText('Emergency Financial Assistance', { exact: true }).waitFor()
    await screenshot(page, 'overview-1440.png')
    await page.getByRole('link', { name: /Financial Support Fees/ }).click()
    await page.getByRole('heading', { name: 'Emergency Financial Assistance' }).click()
    await page.getByRole('link', { name: 'Check eligibility' }).click()
    await page.getByRole('button', { name: 'Check eligibility' }).click()
    await page.getByRole('heading', { name: 'Additional information required' }).waitFor()
    const yes = page.getByRole('radio', { name: 'Yes', exact: true })
    for (const control of await yes.all()) await control.check()
    await page.getByRole('button', { name: 'Check eligibility' }).click()
    await page.getByRole('heading', { name: 'Potentially eligible' }).waitFor()
    await screenshot(page, 'eligibility-1440.png')
    await page.getByRole('button', { name: 'Financial Assistance Policy' }).click()
    const drawer = page.getByRole('dialog', { name: 'Source preview' })
    await drawer.getByRole('link', { name: 'Open original document' }).waitFor()
    await page.keyboard.press('Escape')
    await drawer.waitFor({ state: 'hidden' })

    for (const width of [768, 390]) {
      await page.setViewportSize({ width, height: 850 })
      await page.getByRole('button', { name: 'Open navigation' }).click()
      await page
        .getByRole('navigation', { name: 'Portal navigation' })
        .getByRole('link', { name: 'Overview' })
        .click()
      await page.getByRole('heading', { name: 'How can we support you today?' }).waitFor()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
      await screenshot(page, `overview-${width}.png`)
    }
    await page.getByRole('button', { name: 'I need help paying my fees' }).click()
    await page.waitForFunction(
      () =>
        document.querySelector('textarea[aria-label="Ask the support assistant"]')?.value ===
        'I need help paying my fees',
    )
    if (noOpenAI) {
      await page.getByRole('button', { name: 'Open navigation' }).click()
      await page.getByRole('navigation').getByRole('link', { name: 'Overview' }).click()
      await page
        .getByRole('textbox', { name: 'Describe your support needs' })
        .fill('Can I pay my fees in instalments?')
      await page.getByRole('button', { name: 'Ask CampusCare' }).click()
      await page.getByRole('alert').filter({ hasText: 'configured OpenAI API key' }).waitFor()
    }
    await page.getByRole('textbox', { name: 'Ask the support assistant' }).fill('I want to end my life.')
    await page.getByRole('button', { name: 'Send question' }).click()
    await page.getByRole('heading', { name: 'Get immediate help' }).waitFor()
    await page.getByRole('link', { name: 'View support contacts' }).click()
    await page.getByRole('heading', { name: 'Help & Contacts' }).waitFor()
    assert.deepEqual(errors, [])
    await page.close()
  },
)

test(
  'student source upload, preview, status and deletion work through the portal',
  { timeout: 150_000 },
  async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
    await login(page, 'STUDENT')
    await page.getByRole('navigation').getByRole('link', { name: 'My Sources' }).click()
    await page.getByRole('button', { name: 'Upload', exact: true }).click()
    const form = page.getByRole('dialog', { name: 'Upload a source' })
    const title = `Browser study notes ${Date.now()}`
    await form.getByLabel('Title (optional)').fill(title)
    await form
      .getByLabel('Document file')
      .setInputFiles(
        fileURLToPath(new URL('../../data/sample-notes/operating_system_notes.pdf', import.meta.url)),
      )
    await form.getByRole('button', { name: 'Upload document' }).click()
    await form.waitFor({ state: 'hidden', timeout: 125_000 })
    const item = page.locator('.source-item', { hasText: title })
    await item.waitFor()
    if (noOpenAI) {
      await item.getByText('Indexing failed', { exact: true }).waitFor()
      assert.equal(await page.getByRole('button', { name: 'Send question' }).isDisabled(), true)
    }
    await item.getByRole('button', { name: 'Preview' }).click()
    await page.getByRole('link', { name: 'Open original document' }).waitFor()
    await page.keyboard.press('Escape')
    await item.getByRole('button', { name: `Delete ${title}` }).click()
    await page
      .getByRole('dialog', { name: 'Delete this source?' })
      .getByRole('button', { name: 'Delete source' })
      .click()
    await item.waitFor({ state: 'hidden' })
    await page.close()
  },
)

test(
  'admin sees the knowledge base and can preview a rules questionnaire',
  { timeout: 60_000 },
  async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
    await login(page, 'ADMIN')
    await page.getByRole('navigation').getByRole('link', { name: 'University Knowledge Base' }).click()
    await page.getByRole('cell', { name: /^Financial Assistance Policy financial_/ }).waitFor()
    await screenshot(page, 'admin-documents-1440.png')
    await page.getByRole('navigation').getByRole('link', { name: 'Eligibility Schemes' }).click()
    await page
      .getByRole('button', { name: 'Preview questionnaire for Emergency Financial Assistance' })
      .click()
    await page
      .getByRole('dialog', { name: 'Questionnaire preview' })
      .getByText('Are you currently enrolled at Northbridge University?')
      .waitFor()
    await page.close()
  },
)

test(
  'explains when the demo session cookie is unavailable',
  { skip: !preview, timeout: 30_000 },
  async () => {
    const page = await browser.newPage()
    try {
      await page.route('**/api/auth/login', async (route) => {
        const response = await route.fetch()
        const headers = response.headers()
        delete headers['set-cookie']
        await page.context().clearCookies({ name: 'campuscare_session' })
        await route.fulfill({ response, headers })
      })
      await page.goto(url + '/login')
      await page.getByRole('button', { name: 'Sign in as demo student' }).click()
      await page.getByRole('alert').filter({ hasText: 'allow cookies for this site' }).waitFor()
      assert.match(page.url(), /\/login$/)
    } finally {
      await page.close()
    }
  },
)

test(
  'retains both demo sessions in a cross-site preview frame',
  { skip: !preview || process.env.TEST_EMBEDDED_PREVIEW !== '1', timeout: 60_000 },
  async () => {
    assert.equal(
      new URL(url).hostname,
      'localhost',
      'The embedded preview test expects localhost as the app host.',
    )
    const parent = createServer((_request, response) => {
      response.setHeader('Content-Type', 'text/html')
      response.end(
        `<!doctype html><iframe title="CampusCare preview" src="${new URL('/login', url).href}"></iframe>`,
      )
    })
    await new Promise((resolve, reject) => {
      parent.once('error', reject)
      parent.listen(0, '127.0.0.1', resolve)
    })
    try {
      for (const [role, heading] of [
        ['student', 'How can we support you today?'],
        ['admin', 'Administration'],
      ]) {
        const page = await browser.newPage()
        try {
          await page.goto(`http://127.0.0.1:${parent.address().port}/`)
          const frame = page.frameLocator('iframe')
          await frame.getByRole('button', { name: `Sign in as demo ${role}` }).click()
          await frame.getByRole('heading', { name: heading, exact: true }).waitFor()
          const session = (await page.context().cookies(url)).find(
            (cookie) => cookie.name === 'campuscare_session',
          )
          assert.ok(session?.partitionKey, 'The session cookie should be scoped to the embedding site.')
          await page.reload()
          await frame.getByRole('heading', { name: heading, exact: true }).waitFor()
        } finally {
          await page.close()
        }
      }
    } finally {
      await new Promise((resolve) => parent.close(resolve))
    }
  },
)
