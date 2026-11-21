import type { FastifyRequest, FastifyReply } from 'fastify'
import { SESSION_COOKIE_NAME, validateSession } from './auth.js'
import type { ProblemDetails } from '../types.js'

export class CustomHttpError extends Error {
  public statusCode: number
  public title: string

  constructor(statusCode: number, title: string, message: string) {
    super(message)
    this.statusCode = statusCode
    this.title = title
    Object.setPrototypeOf(this, CustomHttpError.prototype)
  }
}

/**
 * Fastify preHandler to enforce server-side session authentication.
 * Never trusts client headers or client-provided roles.
 */
export async function authenticate(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  // If user is already authenticated
  if (req.user) {
    return
  }

  const rawToken = req.cookies?.[SESSION_COOKIE_NAME]
  if (!rawToken) {
    return reply.code(401).type('application/problem+json').send({
      type: 'https://example.com/problems/unauthorized',
      title: 'Unauthorized',
      status: 401,
      detail: 'Требуется авторизация в системе.',
      instance: req.url,
    } satisfies ProblemDetails)
  }

  const app = req.server as any
  const valid = await validateSession(app.prisma, rawToken)
  if (!valid) {
    return reply.code(401).type('application/problem+json').send({
      type: 'https://example.com/problems/unauthorized',
      title: 'Unauthorized',
      status: 401,
      detail: 'Сессия истекла или недействительна.',
      instance: req.url,
    } satisfies ProblemDetails)
  }

  req.user = valid.user
  req.session = valid.session
}
