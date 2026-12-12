import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { z } from 'zod'
import type { ErrorRequestHandler, NextFunction, Request, Response } from 'express'

const config = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().url(),
  DIRECT_URL: z.string().url(),
  SESSION_SECRET: z.string().min(32),
  AI_SERVICE_KEY: z.string().min(32),
  AI_SERVICE_URL: z.string().url().default('http://127.0.0.1:8000'),
  WEB_ORIGIN: z.string().url().default('http://localhost:3000'),
  EXTRA_WEB_ORIGIN: z.string().url().optional(),
  COOKIE_SECURE: z.enum(['0', '1']).optional(),
  PREVIEW_PARTITIONED_SESSION: z.enum(['0', '1']).default('0'),
  BACKEND_TRUST_PROXY: z.enum(['0', '1']).default('0'),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  UNIVERSITY_STORAGE_BUCKET: z.string().default('university-policies'),
  PERSONAL_STORAGE_BUCKET: z.string().default('student-sources'),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().min(1).max(4).default(4),
  PREVIEW_STORAGE_DIR: z.string().min(1).optional(),
})
export const env = config.parse(process.env)
if (
  env.PREVIEW_PARTITIONED_SESSION === '1' &&
  (env.NODE_ENV === 'production' || env.COOKIE_SECURE !== '1')
)
  throw new Error('Partitioned preview sessions require secure cookies in the preview environment.')
if (env.PREVIEW_STORAGE_DIR && env.NODE_ENV === 'production')
  throw new Error('Preview storage cannot run in production.')
if (!env.PREVIEW_STORAGE_DIR && !(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY))
  throw new Error('Configure private Supabase Storage before starting Express.')
if (env.SUPABASE_URL && new URL(env.SUPABASE_URL).protocol !== 'https:')
  throw new Error('Supabase Storage requires HTTPS.')
export const db = new PrismaClient()
export const categories = [
  'academic',
  'wellbeing',
  'financial',
  'accommodation',
  'social',
  'accessibility',
] as const
export const category = z.enum(categories)
export const identifier = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[A-Za-z0-9_-]+$/)
export const stringParam = (req: Request, key = 'id') => identifier.parse(req.params[key])
export const send = (res: Response, data: unknown, status = 200) => res.status(status).json({ data })

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}
export const missing = () => new HttpError(404, 'NOT_FOUND', 'This item could not be found.')
export const unavailablePolicy = () =>
  new HttpError(
    409,
    'POLICY_REVIEW',
    'The supporting policy is under review. Contact the responsible department for guidance.',
  )
export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error)
    return
  }
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: { code: error.code, message: error.message } })
    return
  }
  if (error instanceof z.ZodError) {
    const issue = error.issues[0]
    const field = issue?.path.join('.')
    res.status(400).json({
      error: {
        code: 'VALIDATION',
        message: `${field ? field + ': ' : ''}${issue?.message || 'Invalid input.'}`,
      },
    })
    return
  }
  if (error?.code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({
      error: { code: 'FILE_SIZE', message: `Choose a file of ${env.MAX_UPLOAD_SIZE_MB} MB or less.` },
    })
    return
  }
  if (error?.name === 'MulterError' || error?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'REQUEST', message: 'The request could not be read.' } })
    return
  }
  if (error?.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'REQUEST_SIZE', message: 'The request is too large.' } })
    return
  }
  if (error?.code === 'P2025') {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'This item could not be found.' } })
    return
  }
  if (error?.code === 'P2002' || error?.code === 'P2003') {
    res.status(409).json({
      error: {
        code: 'RECORD_CONFLICT',
        message: 'This record conflicts with existing data. Review its linked records.',
      },
    })
    return
  }
  console.error('Request failed', error?.code || error?.name || 'Unknown error')
  res.status(500).json({
    error: {
      code: 'INTERNAL',
      message: 'CampusCare could not complete that request. Please try again.',
    },
  })
}
export function initialiseResponse(_req: Request, res: Response, next: NextFunction) {
  res.set('Cache-Control', 'private, no-store')
  next()
}
