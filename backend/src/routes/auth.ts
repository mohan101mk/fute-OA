import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { compare, hashSync } from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../db/client.js';
import { publicDemoAccounts } from '../db/demo-accounts.js';
import { endSession, publicUserSelect, requireSession, sessionResponse, signedInUser, startSession } from '../auth/session.js';

const router = Router();
const dummyPasswordHash = hashSync('unused-placeholder-password', 12);

const loginSchema = z.object({
  organization: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{1,63}$/),
  email: z.string().trim().toLowerCase().max(254).email(),
  password: z.string().min(1).refine((value) => Buffer.byteLength(value) <= 72),
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: 'Too many sign-in attempts. Please try again later.' },
});

router.get('/demo-accounts', (_request, response) => {
  response.json({ accounts: publicDemoAccounts() });
});

router.post('/login', loginLimiter, async (request, response) => {
  const result = loginSchema.safeParse(request.body);
  if (!result.success) {
    response.status(400).json({ error: 'Enter a valid organisation, email and password.' });
    return;
  }

  const { organization, email, password } = result.data;
  const account = await prisma.user.findFirst({
    where: { email, organization: { slug: organization } },
    select: { ...publicUserSelect, passwordHash: true },
  });

  const passwordMatches = await compare(password, account?.passwordHash ?? dummyPasswordHash);
  if (!account || !passwordMatches) {
    response.status(401).json({ error: 'Invalid organisation, email or password.' });
    return;
  }

  const { passwordHash: _passwordHash, ...user } = account;
  await startSession(request, response, user);
  response.json(sessionResponse(user));
});

router.get('/me', requireSession, (request, response) => {
  response.json(sessionResponse(signedInUser(request)));
});

router.post('/logout', async (request, response) => {
  await endSession(request, response);
  response.status(204).end();
});

export default router;
