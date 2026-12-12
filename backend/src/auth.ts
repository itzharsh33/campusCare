import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { Router, type Request, type Response, type NextFunction, type RequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import type { Role } from '@prisma/client'
import { db, env, HttpError, send } from './config.js'

type CurrentUser = { id: string; name: string; email: string; role: Role }
declare module 'express-serve-static-core' {
  interface Request {
    user?: CurrentUser
  }
}
export const userFields = { id: true, name: true, email: true, role: true } as const
const COOKIE = 'campuscare_session'
const lifetime = 1000 * 60 * 60 * 12
const partitionedPreview = env.PREVIEW_PARTITIONED_SESSION === '1'
const cookieOptions = {
  httpOnly: true,
  secure: env.COOKIE_SECURE ? env.COOKIE_SECURE === '1' : env.NODE_ENV === 'production',
  sameSite: partitionedPreview ? ('none' as const) : ('lax' as const),
  partitioned: partitionedPreview,
  path: '/',
}
const loginBody = z
  .object({
    email: z
      .string()
      .trim()
      .email()
      .max(254)
      .transform((v) => v.toLowerCase()),
    password: z.string().min(1).max(100),
  })
  .strict()
const fakePassword = '$2b$12$VPtrjFqEQxPwJVDKx2VPCeM03i8JyzIgeE0OIB/pbldL5ndAqtjES'
const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) =>
    next(new HttpError(429, 'RATE_LIMIT', 'Too many sign-in attempts. Try again in 15 minutes.')),
})
const origins = new Set([
  new URL(env.WEB_ORIGIN).origin,
  ...(env.EXTRA_WEB_ORIGIN ? [new URL(env.EXTRA_WEB_ORIGIN).origin] : []),
])
export const userRateLimit = (limit: number) =>
  rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => req.user!.id,
    handler: (_req, _res, next) =>
      next(new HttpError(429, 'RATE_LIMIT', 'Too many requests. Wait a minute and try again.')),
  })
export const tokenHash = (token: string) =>
  createHmac('sha256', env.SESSION_SECRET).update(token).digest('hex')

export const csrf: RequestHandler = (req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next()
    return
  }
  if (req.get('X-CampusCare-Request') !== '1' || !origins.has(req.get('Origin') || '')) {
    next(new HttpError(403, 'ORIGIN', 'Refresh the portal and try again from the CampusCare page.'))
    return
  }
  next()
}
export function internal(req: Request, _res: Response, next: NextFunction) {
  const input = Buffer.from(req.get('X-CampusCare-Service') || '')
  const expected = Buffer.from(env.AI_SERVICE_KEY)
  if (input.length !== expected.length || !timingSafeEqual(input, expected))
    throw new HttpError(401, 'SERVICE_AUTH', 'Service authentication required.')
  next()
}
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE]
  if (typeof token !== 'string' || !/^[\da-f]{64}$/.test(token))
    throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in to continue.')
  const session = await db.session.findUnique({
    where: { tokenHash: tokenHash(token) },
    include: { user: { select: userFields } },
  })
  if (!session || session.expiresAt <= new Date())
    throw new HttpError(401, 'UNAUTHENTICATED', 'Your session has expired. Sign in to continue.')
  req.user = session.user
  next()
}
export const role =
  (expected: Role): RequestHandler =>
  (req, _res, next) => {
    if (req.user?.role !== expected) {
      next(new HttpError(403, 'PERMISSION', 'You do not have permission to open this page.'))
      return
    }
    next()
  }
export const authentication = Router()
authentication.post('/login', loginLimiter, async (req, res) => {
  const { email, password } = loginBody.parse(req.body)
  const user = await db.user.findUnique({ where: { email } })
  const valid = await bcrypt.compare(password, user?.passwordHash || fakePassword)
  if (!user || !valid) throw new HttpError(401, 'LOGIN', 'The email address or password is incorrect.')
  const token = randomBytes(32).toString('hex')
  await db.$transaction([
    db.session.deleteMany({
      where: {
        userId: user.id,
        OR: [
          { expiresAt: { lte: new Date() } },
          ...(typeof req.cookies?.[COOKIE] === 'string'
            ? [{ tokenHash: tokenHash(req.cookies[COOKIE]) }]
            : []),
        ],
      },
    }),
    db.session.create({
      data: { tokenHash: tokenHash(token), userId: user.id, expiresAt: new Date(Date.now() + lifetime) },
    }),
  ])
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: lifetime })
  send(res, { id: user.id, name: user.name, email: user.email, role: user.role })
})
authentication.post('/logout', async (req, res) => {
  if (typeof req.cookies?.[COOKIE] === 'string')
    await db.session.deleteMany({ where: { tokenHash: tokenHash(req.cookies[COOKIE]) } })
  res.clearCookie(COOKIE, cookieOptions)
  send(res, true)
})
authentication.get('/me', authenticate, (req, res) => send(res, req.user))
