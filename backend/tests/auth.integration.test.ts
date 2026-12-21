import 'dotenv/config';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { prisma } from '../src/db/client.js';
import { SESSION_COOKIE } from '../src/auth/session.js';

const credentials = {
  designer: { organization: 'alpha', email: 'designer@alpha.example', key: 'SEED_ALPHA_DESIGNER_PASSWORD', role: 'DESIGNER', project: 'Cedar Heights' },
  reviewer: { organization: 'alpha', email: 'reviewer@alpha.example', key: 'SEED_ALPHA_REVIEWER_PASSWORD', role: 'REVIEWER', project: 'Cedar Heights' },
  marketing: { organization: 'alpha', email: 'marketing@alpha.example', key: 'SEED_ALPHA_MARKETING_PASSWORD', role: 'MARKETING', project: 'Cedar Heights' },
  beta: { organization: 'beta', email: 'reviewer@beta.example', key: 'SEED_BETA_REVIEWER_PASSWORD', role: 'REVIEWER', project: 'Maple Court' },
  betaDesigner: { organization: 'beta', email: 'designer@beta.example', key: 'SEED_BETA_DESIGNER_PASSWORD', role: 'DESIGNER', project: 'Maple Court' },
  betaMarketing: { organization: 'beta', email: 'marketing@beta.example', key: 'SEED_BETA_MARKETING_PASSWORD', role: 'MARKETING', project: 'Maple Court' },
} as const;

type Account = keyof typeof credentials;
type Login = { cookie: string; tokenHash: string; cookieHeader: string };

const sessionHashes = new Set<string>();
const sessions = {} as Record<Account, Login>;
let alphaProjectId: string;
let betaProjectId: string;

function loginBody(account: Account) {
  const { organization, email, key } = credentials[account];
  const password = process.env[key];
  if (!password) throw new Error('Configure ' + key + ' before running authentication tests.');
  return { organization, email, password };
}

async function login(account: Account, existingCookie?: string, origin?: string): Promise<Login> {
  const req = request(app).post('/api/auth/login');
  if (existingCookie) req.set('Cookie', existingCookie);
  if (origin) req.set('Origin', origin);
  const response = await req.send(loginBody(account)).expect(200);

  const headers = response.headers['set-cookie'];
  if (!Array.isArray(headers) || headers.length === 0) throw new Error('Expected a session cookie.');
  const cookieHeader = headers[0];
  const cookie = cookieHeader.split(';')[0];
  const token = cookie.slice(SESSION_COOKIE.length + 1);
  const tokenHash = createHash('sha256').update(token).digest('hex');
  sessionHashes.add(tokenHash);

  expect(response.body.user.role).toBe(credentials[account].role);
  expect(response.body.user.organization.slug).toBe(credentials[account].organization);
  expect(response.body.user).not.toHaveProperty('passwordHash');

  return { cookie, tokenHash, cookieHeader };
}

beforeAll(async () => {
  const [alpha, beta] = await Promise.all([
    prisma.project.findFirstOrThrow({ where: { organization: { slug: 'alpha' }, name: 'Cedar Heights' }, select: { id: true } }),
    prisma.project.findFirstOrThrow({ where: { organization: { slug: 'beta' }, name: 'Maple Court' }, select: { id: true } }),
  ]);
  alphaProjectId = alpha.id;
  betaProjectId = beta.id;

  for (const account of Object.keys(credentials) as Account[]) {
    sessions[account] = await login(account);
  }
}, 20000);

afterAll(async () => {
  try {
    await prisma.session.deleteMany({ where: { tokenHash: { in: [...sessionHashes] } } });
  } finally {
    await prisma.$disconnect();
  }
});

describe('Authentication', () => {
  it('requires authentication on the projects and current-session endpoints', async () => {
    await request(app).get('/api/projects').expect(401);
    await request(app).get('/api/auth/me').expect(401);
  });

  it('exposes only configured demo accounts when the public demo selector is enabled', async () => {
    vi.stubEnv('DEMO_CREDENTIALS_ENABLED', 'false');
    try {
      const disabled = await request(app).get('/api/auth/demo-accounts').expect(200);
      expect(disabled.body.accounts).toHaveLength(0);
      vi.stubEnv('DEMO_CREDENTIALS_ENABLED', 'true');
      const enabled = await request(app).get('/api/auth/demo-accounts').expect(200);
      expect(enabled.headers['cache-control']).toBe('no-store');
      expect(enabled.body.accounts).toHaveLength(6);
      for (const account of Object.keys(credentials) as Account[]) {
        const expected = loginBody(account);
        expect(enabled.body.accounts.some((demo: { organization: string; email: string; password: string }) => demo.organization === expected.organization && demo.email === expected.email && demo.password === expected.password)).toBe(true);
      }
      expect(Object.keys(enabled.body.accounts[0]).sort()).toEqual(['email', 'name', 'organization', 'password', 'role']);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('rejects the wrong organisation, wrong password and malformed credentials', async () => {
    const correct = loginBody('designer');
    await request(app).post('/api/auth/login').send({ ...correct, organization: 'beta' }).expect(401);
    await request(app).post('/api/auth/login').send({ ...correct, password: 'incorrect-test-password' }).expect(401);
    await request(app).post('/api/auth/login').send({ organization: 'alpha' }).expect(400);
  });

  it.each(Object.keys(credentials) as Account[])('authenticates %s and returns only their project', async account => {
    const expected = credentials[account];
    const { cookie } = sessions[account];
    const me = await request(app).get('/api/auth/me').set('Cookie', cookie).expect(200);
    expect(me.body.user.role).toBe(expected.role);
    expect(me.body.user.organization.slug).toBe(expected.organization);
    expect(me.body.user).not.toHaveProperty('passwordHash');

    const response = await request(app).get('/api/projects').set('Cookie', cookie).expect(200);
    expect(response.body.projects.map((project: { name: string }) => project.name)).toEqual([expected.project]);
  });

  it('uses an HttpOnly SameSite session cookie and stores only its hash', async () => {
    const { tokenHash, cookieHeader } = sessions.designer;
    expect(cookieHeader).toContain('HttpOnly');
    expect(cookieHeader).toContain('SameSite=Strict');
    expect(cookieHeader).toContain('Path=/');
    const stored = await prisma.session.findUnique({ where: { tokenHash } });
    expect(stored?.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(stored?.tokenHash).toBe(tokenHash);
  });

  it('rotates an existing session on login and removes the old token on logout', async () => {
    const original = await login('designer');
    const rotated = await login('designer', original.cookie);
    expect(rotated.cookie).not.toBe(original.cookie);
    await request(app).get('/api/auth/me').set('Cookie', original.cookie).expect(401);
    await request(app).get('/api/auth/me').set('Cookie', rotated.cookie).expect(200);
    await request(app).post('/api/auth/logout').set('Cookie', rotated.cookie).expect(204);
    await request(app).get('/api/auth/me').set('Cookie', rotated.cookie).expect(401);
    expect(await prisma.session.count({ where: { tokenHash: rotated.tokenHash } })).toBe(0);
  });

  it('rejects expired sessions', async () => {
    const expired = await login('reviewer');
    await prisma.session.update({ where: { tokenHash: expired.tokenHash }, data: { expiresAt: new Date(0) } });
    await request(app).get('/api/auth/me').set('Cookie', expired.cookie).expect(401);
  });

  it('denies browser mutation requests from an untrusted origin', async () => {
    await request(app).post('/api/auth/login').set('Origin', 'https://example.invalid')
      .send(loginBody('designer')).expect(403);
    await request(app).post('/api/auth/logout').set('Origin', 'https://example.invalid')
      .set('Cookie', sessions.designer.cookie).expect(403);
    await request(app).get('/api/auth/me').set('Cookie', sessions.designer.cookie).expect(200);
  });

  it('uses the deployed HTTPS origin and secure session cookies on Render', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('APP_ORIGIN', undefined);
    vi.stubEnv('RENDER_EXTERNAL_URL', 'https://project-change-desk.onrender.com');
    try {
      const origin = 'https://project-change-desk.onrender.com';
      const session = await login('designer', undefined, origin);
      expect(session.cookieHeader).toContain('Secure');
      await request(app).post('/api/auth/logout').set('Origin', 'http://localhost:5173')
        .set('Cookie', session.cookie).expect(403);
      await request(app).post('/api/auth/logout').set('Origin', origin)
        .set('Cookie', session.cookie).expect(204);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('accepts both local development browser hosts', async () => {
    for (const origin of ['http://127.0.0.1:5173', 'http://localhost:5173']) {
      const session = await login('designer', undefined, origin);
      await request(app).post('/api/auth/logout').set('Origin', origin).set('Cookie', session.cookie).expect(204);
    }
  });
});

describe('Organisation isolation and permissions', () => {
  it('denies cross-tenant project access in both directions', async () => {
    await request(app).get('/api/projects/' + alphaProjectId).set('Cookie', sessions.beta.cookie).expect(404);
    await request(app).get('/api/projects/' + betaProjectId).set('Cookie', sessions.reviewer.cookie).expect(404);
    await request(app).get('/api/projects/' + alphaProjectId + '/versions').set('Cookie', sessions.beta.cookie).expect(404);
    await request(app).get('/api/projects/' + alphaProjectId + '/review-queue').set('Cookie', sessions.beta.cookie).expect(404);
    await request(app).get('/api/projects/' + alphaProjectId).set('Cookie', sessions.reviewer.cookie).expect(200);
    await request(app).get('/api/projects/' + betaProjectId).set('Cookie', sessions.beta.cookie).expect(200);
  });

  it('does not accept a client-supplied organisation identifier to expand access', async () => {
    const response = await request(app).get('/api/projects').query({ organizationId: 'beta' })
      .set('Cookie', sessions.designer.cookie).expect(200);
    expect(response.body.projects.map((project: { id: string }) => project.id)).toEqual([alphaProjectId]);
  });

  it('only allows designers and reviewers to read the document history', async () => {
    const path = '/api/projects/' + alphaProjectId + '/versions';
    await request(app).get(path).set('Cookie', sessions.designer.cookie).expect(200);
    await request(app).get(path).set('Cookie', sessions.reviewer.cookie).expect(200);
    await request(app).get(path).set('Cookie', sessions.marketing.cookie).expect(403);
  });

  it('restricts the reviewer queue and review capability to reviewers', async () => {
    const path = '/api/projects/' + alphaProjectId + '/review-queue';
    await request(app).get(path).set('Cookie', sessions.reviewer.cookie).expect(200);
    await request(app).get(path).set('Cookie', sessions.designer.cookie).expect(403);
    await request(app).get(path).set('Cookie', sessions.marketing.cookie).expect(403);

    const designer = await request(app).get('/api/auth/me').set('Cookie', sessions.designer.cookie).expect(200);
    const reviewer = await request(app).get('/api/auth/me').set('Cookie', sessions.reviewer.cookie).expect(200);
    expect(designer.body.permissions).not.toContain('review_changes');
    expect(reviewer.body.permissions).toContain('review_changes');
    expect(reviewer.body.permissions).not.toContain('upload_documents');
  });
});
