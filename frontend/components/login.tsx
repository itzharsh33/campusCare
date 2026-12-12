'use client'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowRight, BookOpen, Eye, EyeOff, HeartHandshake, LockKeyhole, Sparkles } from 'lucide-react'
import { api, ApiError } from '@/lib/api'
import type { User } from '@/lib/types'
import { Button } from './ui/button'
import { Brand } from './shared'

const credentials = z.object({
  email: z.string().email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
})
type Credentials = z.infer<typeof credentials>
export function Login({ demo }: { demo: boolean }) {
  const [visible, setVisible] = useState(false)
  const [failure, setFailure] = useState('')
  const [pending, setPending] = useState<'student' | 'admin' | 'form' | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Credentials>({ resolver: zodResolver(credentials) })
  async function signIn(values: Credentials, source: 'student' | 'admin' | 'form' = 'form') {
    setFailure('')
    setPending(source)
    try {
      await api<User>('/auth/login', { method: 'POST', body: values })
      const user = await api<User>('/auth/me').catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 401) {
          throw new Error(
            'CampusCare couldn’t keep you signed in. Open the preview link in a browser tab and allow cookies for this site.',
          )
        }
        throw error
      })
      window.location.assign(user.role === 'ADMIN' ? '/admin' : '/overview')
    } catch (error) {
      setFailure((error as Error).message)
      setPending(null)
    }
  }
  function signInAsDemo(role: 'student' | 'admin') {
    return signIn(
      {
        email: `${role}@campuscare.example`,
        password: role === 'student' ? 'CampusCare-Student-2026!' : 'CampusCare-Admin-2026!',
      },
      role,
    )
  }
  return (
    <main className="login-page">
      <section className="login-brand-panel">
        <Brand light />
        <div className="login-story">
          <p className="eyebrow">
            <span className="status-dot" /> NORTHBRIDGE UNIVERSITY
          </p>
          <h1>
            Find support.
            <br />
            Take the next step.
          </h1>
          <p className="login-story-copy">
            One place to find university resources, understand your options, and make a plan that works
            for you.
          </p>
          <div className="login-features">
            <div>
              <BookOpen size={19} />
              <span>Explore verified university resources</span>
            </div>
            <div>
              <Sparkles size={19} />
              <span>Get guidance for your situation</span>
            </div>
            <div>
              <HeartHandshake size={19} />
              <span>Connect with the right people</span>
            </div>
          </div>
        </div>
        <div className="login-campus">
          NORTHBRIDGE UNIVERSITY <span>·</span> FICTIONAL DEMONSTRATION
        </div>
      </section>
      <section className="login-form-panel">
        <div className="login-form-wrap">
          <div className="login-form-icon">
            <LockKeyhole size={21} />
          </div>
          <h2>Sign in to CampusCare</h2>
          <p className="muted login-subtitle">Use your campus account to access the support portal.</p>
          <form onSubmit={handleSubmit((values) => signIn(values))} className="stack" noValidate>
            <label className="field">
              Email address
              <input
                className="input"
                type="email"
                autoComplete="username"
                placeholder="you@campuscare.example"
                {...register('email')}
              />
              {errors.email && <span className="error-text">{errors.email.message}</span>}
            </label>
            <label className="field">
              Password
              <span className="password-field">
                <input
                  className="input"
                  type={visible ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  {...register('password')}
                />
                <button
                  type="button"
                  className="icon-control"
                  onClick={() => setVisible(!visible)}
                  aria-label={visible ? 'Hide password' : 'Show password'}
                >
                  {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </span>
              {errors.password && <span className="error-text">{errors.password.message}</span>}
            </label>
            {failure && (
              <div className="notice danger" role="alert">
                {failure}
              </div>
            )}
            <Button type="submit" className="full-button" disabled={pending !== null}>
              {pending === 'form' ? 'Signing in…' : 'Sign in'}
              <ArrowRight size={17} />
            </Button>
          </form>
          {demo && (
            <div className="demo-login">
              <p>Try the demonstration</p>
              <div>
                <Button
                  variant="secondary"
                  size="small"
                  disabled={pending !== null}
                  onClick={() => signInAsDemo('student')}
                >
                  {pending === 'student' ? 'Signing in…' : 'Sign in as demo student'}
                </Button>
                <Button
                  variant="secondary"
                  size="small"
                  disabled={pending !== null}
                  onClick={() => signInAsDemo('admin')}
                >
                  {pending === 'admin' ? 'Signing in…' : 'Sign in as demo admin'}
                </Button>
              </div>
            </div>
          )}
          <p className="login-private">
            <LockKeyhole size={14} /> Access is limited to authorised campus accounts.
          </p>
        </div>
      </section>
    </main>
  )
}
