import { createHash, randomBytes } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { CookieOptions, Request, RequestHandler, Response } from 'express';
import { prisma } from '../db/client.js';
import { permissionsFor, type Permission } from './permissions.js';

export const SESSION_COOKIE = 'pcd_session';
const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;

export const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  department: true,
  organizationId: true,
  organization: { select: { id: true, name: true, slug: true, branding: true } },
} as const satisfies Prisma.UserSelect;

type PublicUser = Prisma.UserGetPayload<{ select: typeof publicUserSelect }>;

declare global {
  namespace Express {
    interface Request {
      auth?: PublicUser;
    }
  }
}

function cookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
  };
}

function tokenHash(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function requestTokenHash(request: Request) {
  const token = request.cookies?.[SESSION_COOKIE];
  return typeof token === 'string' && /^[a-f0-9]{64}$/.test(token) ? tokenHash(token) : null;
}

export function sessionResponse(user: PublicUser) {
  return { user, permissions: permissionsFor(user.role) };
}

export async function startSession(request: Request, response: Response, user: PublicUser) {
  const token = randomBytes(32).toString('hex');
  const previousToken = requestTokenHash(request);
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    if (previousToken) {
      await tx.session.deleteMany({ where: { tokenHash: previousToken } });
    }

    await tx.session.deleteMany({
      where: { organizationId: user.organizationId, userId: user.id, expiresAt: { lte: now } },
    });
    await tx.session.create({
      data: {
        organizationId: user.organizationId,
        userId: user.id,
        tokenHash: tokenHash(token),
        expiresAt: new Date(now.getTime() + SESSION_DURATION_MS),
      },
    });
  });

  response.cookie(SESSION_COOKIE, token, { ...cookieOptions(), maxAge: SESSION_DURATION_MS });
}

export async function endSession(request: Request, response: Response) {
  const hash = requestTokenHash(request);
  if (hash) {
    await prisma.session.deleteMany({ where: { tokenHash: hash } });
  }
  response.clearCookie(SESSION_COOKIE, cookieOptions());
}

export const requireSession: RequestHandler = async (request, response, next) => {
  const hash = requestTokenHash(request);
  if (!hash) {
    response.status(401).json({ error: 'Please sign in.' });
    return;
  }

  const session = await prisma.session.findUnique({
    where: { tokenHash: hash },
    select: { expiresAt: true, user: { select: publicUserSelect } },
  });

  if (!session || session.expiresAt <= new Date()) {
    response.status(401).json({ error: 'Please sign in.' });
    return;
  }

  request.auth = session.user;
  next();
};

export function signedInUser(request: Request): PublicUser {
  if (!request.auth) throw new Error('Authentication middleware is required.');
  return request.auth;
}

export function requirePermission(permission: Permission): RequestHandler {
  return (request, response, next) => {
    if (!permissionsFor(signedInUser(request).role).includes(permission)) {
      response.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}
