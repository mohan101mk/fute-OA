import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { prisma } from '../src/db/client.js';

const sampleV1 = new URL('../../samples/alpha-cedar-heights-v1.txt', import.meta.url);
const sampleV2 = new URL('../../samples/alpha-cedar-heights-v2.txt', import.meta.url);
const expectedChanges = [
  { field: 'Entrance facade', oldValue: 'limestone', newValue: 'terracotta', oldEvidence: 'Entrance facade: limestone.', newEvidence: 'Entrance facade: terracotta.', affectedDepartments: ['MARKETING'], suggestedAction: 'Update facade descriptions.', impactInferred: true, impactNote: 'Marketing impact is inferred.' },
  { field: 'Clubhouse area', oldValue: '1,200 sqm', newValue: '1,350 sqm', oldEvidence: 'Clubhouse area: 1,200 sqm.', newEvidence: 'Clubhouse area: 1,350 sqm.', affectedDepartments: ['MARKETING', 'SALES'], suggestedAction: 'Update advertised clubhouse area.', impactInferred: true, impactNote: 'Department impact is inferred.' },
  { field: 'Sales gallery opening', oldValue: '15 March 2027', newValue: '22 March 2027', oldEvidence: 'Sales gallery opening: 15 March 2027.', newEvidence: 'Sales gallery opening: 22 March 2027.', affectedDepartments: ['SALES', 'MARKETING'], suggestedAction: 'Update launch communications.', impactInferred: true, impactNote: 'Department impact is inferred.' },
];

let projectId: string;
let designer: string;
let reviewer: string;
let marketing: string;
let beta: string;
let sales: string;
let salesId: string;
let betaMarketing: string;
let betaMarketingId: string;
const cookies: string[] = [];

async function login(organization: string, email: string, passwordKey: string) {
  const password = process.env[passwordKey];
  if (!password) throw new Error('Configure ' + passwordKey);
  const response = await request(app).post('/api/auth/login').send({ organization, email, password }).expect(200);
  const headers = response.headers['set-cookie'];
  if (!Array.isArray(headers) || !headers.length) throw new Error('Missing session cookie');
  const cookie = headers[0].split(';')[0];
  cookies.push(cookie);
  return cookie;
}

async function uploadPair() {
  const [v1, v2] = await Promise.all([readFile(sampleV1), readFile(sampleV2)]);
  const upload = (content: Buffer, filename: string) => request(app).post('/api/projects/' + projectId + '/versions')
    .set('Cookie', designer).attach('file', content, { filename, contentType: 'text/plain' }).expect(201);
  const oldVersion = await upload(v1, 'v1.txt');
  const newVersion = await upload(v2, 'v2.txt');
  return { oldVersionId: oldVersion.body.version.id, newVersionId: newVersion.body.version.id };
}

function comparisonPath(id?: string) {
  return '/api/projects/' + projectId + '/comparisons' + (id ? '/' + id : '');
}

function mockProvider(changes = expectedChanges) {
  const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({
    id: 'test-completion', object: 'chat.completion', created: 1, model: 'test-model',
    choices: [{ index: 0, message: { role: 'assistant', content: JSON.stringify({ changes }) }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 350, completion_tokens: 260, total_tokens: 610 },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function useGroq() {
  vi.stubEnv('AI_PROVIDER', 'groq');
  vi.stubEnv('GROQ_API_KEY', 'unit-test-key');
  vi.stubEnv('GROQ_MODEL', 'openai/gpt-oss-120b');
}

beforeAll(async () => {
  const org = await prisma.organization.findUniqueOrThrow({ where: { slug: 'alpha' } });
  const project = await prisma.project.create({ data: { organizationId: org.id, name: 'AI verification ' + randomUUID() } });
  projectId = project.id;
  designer = await login('alpha', 'designer@alpha.example', 'SEED_ALPHA_DESIGNER_PASSWORD');
  reviewer = await login('alpha', 'reviewer@alpha.example', 'SEED_ALPHA_REVIEWER_PASSWORD');
  marketing = await login('alpha', 'marketing@alpha.example', 'SEED_ALPHA_MARKETING_PASSWORD');
  beta = await login('beta', 'reviewer@beta.example', 'SEED_BETA_REVIEWER_PASSWORD');
  const marketer = await prisma.user.findUniqueOrThrow({ where: { organizationId_email: { organizationId: org.id, email: 'marketing@alpha.example' } } });
  const salesEmail = 'sales-' + randomUUID() + '@alpha.example';
  const salesUser = await prisma.user.create({ data: {
    organizationId: org.id, name: 'Test Sales', email: salesEmail, role: 'SALES', department: 'SALES', passwordHash: marketer.passwordHash,
  } });
  salesId = salesUser.id;
  sales = await login('alpha', salesEmail, 'SEED_ALPHA_MARKETING_PASSWORD');
  const betaOrg = await prisma.organization.findUniqueOrThrow({ where: { slug: 'beta' } });
  const betaMarketingEmail = 'marketing-' + randomUUID() + '@beta.example';
  const betaMarketingUser = await prisma.user.create({ data: {
    organizationId: betaOrg.id, name: 'Test Beta Marketing', email: betaMarketingEmail, role: 'MARKETING', department: 'MARKETING', passwordHash: marketer.passwordHash,
  } });
  betaMarketingId = betaMarketingUser.id;
  betaMarketing = await login('beta', betaMarketingEmail, 'SEED_ALPHA_MARKETING_PASSWORD');
}, 20000);

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

afterAll(async () => {
  try {
    for (const cookie of cookies) await request(app).post('/api/auth/logout').set('Cookie', cookie);
    if (projectId) {
      await prisma.alert.deleteMany({ where: { change: { comparison: { projectId } } } });
      await prisma.reviewDecision.deleteMany({ where: { change: { comparison: { projectId } } } });
      await prisma.change.deleteMany({ where: { comparison: { projectId } } });
      await prisma.comparison.deleteMany({ where: { projectId } });
      await prisma.documentVersion.deleteMany({ where: { projectId } });
      await prisma.project.delete({ where: { id: projectId } });
    }
    if (salesId) await prisma.user.delete({ where: { id: salesId } });
    if (betaMarketingId) await prisma.user.delete({ where: { id: betaMarketingId } });
  } finally { await prisma.$disconnect(); }
});

describe('AI comparisons', () => {
  it('stores the three evidence-backed Cedar Heights changes as pending review', async () => {
    useGroq();
    const provider = mockProvider();
    const pair = await uploadPair();
    const response = await request(app).post(comparisonPath()).set('Cookie', designer).send(pair).expect(200);
    expect(response.body.comparison).toMatchObject({ status: 'COMPLETED', provider: 'GROQ', model: 'openai/gpt-oss-120b' });
    expect(response.body.comparison.changes).toHaveLength(3);
    expect(response.body.comparison.changes).toEqual(expect.arrayContaining(expectedChanges.map(change => expect.objectContaining({ ...change, status: 'PENDING' }))));
    expect(provider).toHaveBeenCalledTimes(1);
    expect(String(provider.mock.calls[0][0])).toContain('https://api.groq.com/openai/v1/chat/completions');
    expect(response.body.comparison).toMatchObject({ inputTokens: 350, outputTokens: 260, retryAvailable: false });
    const reviewerView = await request(app).get(comparisonPath(response.body.comparison.id)).set('Cookie', reviewer).expect(200);
    expect(reviewerView.body.comparison.changes).toHaveLength(3);
    const duplicate = await request(app).post(comparisonPath()).set('Cookie', designer).send(pair).expect(200);
    expect(duplicate.body.comparison.id).toBe(response.body.comparison.id);
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it('publishes only approved changes, records decisions and alerts each affected department exactly once', async () => {
    useGroq();
    mockProvider(expectedChanges.map(change => change.field === 'Clubhouse area'
      ? { ...change, affectedDepartments: ['MARKETING', 'SALES', 'DESIGN', 'REVIEW'] } : change));
    const pair = await uploadPair();
    const result = await request(app).post(comparisonPath()).set('Cookie', designer).send(pair).expect(200);
    const changes = result.body.comparison.changes;
    const facade = changes.find((change: { field: string }) => change.field === 'Entrance facade');
    const clubhouse = changes.find((change: { field: string }) => change.field === 'Clubhouse area');
    const gallery = changes.find((change: { field: string }) => change.field === 'Sales gallery opening');
    const path = '/api/projects/' + projectId;
    const decisionPath = (id: string) => path + '/changes/' + id + '/decision';
    const get = (suffix: string, cookie: string) => request(app).get(path + suffix).set('Cookie', cookie);
    const decide = (id: string, cookie: string, decision: string, comment: string) =>
      request(app).post(decisionPath(id)).set('Cookie', cookie).send({ decision, comment });

    const queue = await get('/review-queue', reviewer).expect(200);
    const workspaceQueue = await request(app).get('/api/projects/review-queue').set('Cookie', reviewer).expect(200);
    expect(workspaceQueue.body.changes).toEqual(expect.arrayContaining([expect.objectContaining({
      id: facade.id, comparison: expect.objectContaining({ project: expect.objectContaining({ id: projectId }) }),
    })]));
    await request(app).get('/api/projects/review-queue').set('Cookie', marketing).expect(403);
    await request(app).get('/api/projects/review-queue').set('Cookie', designer).expect(403);
    const betaQueue = await request(app).get('/api/projects/review-queue').set('Cookie', beta).expect(200);
    expect(betaQueue.body.changes.some((item: { id: string }) => item.id === facade.id)).toBe(false);
    expect(queue.body.changes).toEqual(expect.arrayContaining([expect.objectContaining({ id: facade.id, oldEvidence: facade.oldEvidence })]));
    const before = await get('/approved-changes', marketing).expect(200);
    const alertsBefore = await get('/alerts', marketing).expect(200);
    await decide(facade.id, designer, 'APPROVED', 'Review').expect(403);
    await decide(facade.id, marketing, 'APPROVED', 'Review').expect(403);
    await decide(facade.id, sales, 'APPROVED', 'Review').expect(403);
    const cedar = await prisma.project.findFirstOrThrow({ where: { name: 'Cedar Heights', organization: { slug: 'alpha' } } });
    await request(app).post('/api/projects/' + cedar.id + '/changes/' + facade.id + '/decision').set('Cookie', reviewer).send({ decision: 'APPROVED', comment: 'Wrong project' }).expect(404);
    await decide(facade.id, beta, 'APPROVED', 'Review').expect(404);
    await decide(facade.id, reviewer, 'APPROVED', '  ').expect(400);
    await get('/review-queue', marketing).expect(403);
    await get('/approved-changes', beta).expect(404);
    await get('/alerts', beta).expect(404);

    const concurrent = await Promise.all([
      decide(facade.id, reviewer, 'APPROVED', 'Source verified.'),
      decide(facade.id, reviewer, 'APPROVED', 'Source verified.'),
    ]);
    expect(concurrent.map(response => response.status).sort()).toEqual([200, 409]);
    await decide(clubhouse.id, reviewer, 'APPROVED', 'Area verified.').expect(200);
    await decide(gallery.id, reviewer, 'REJECTED', 'Confirm the date first.').expect(200);
    const after = await get('/approved-changes', marketing).expect(200);
    expect(after.body.changes.map((change: { id: string }) => change.id).filter((id: string) => changes.some((change: { id: string }) => change.id === id)).sort()).toEqual([facade.id, clubhouse.id].sort());
    expect(before.body.changes.some((change: { id: string }) => changes.some((candidate: { id: string }) => candidate.id === change.id))).toBe(false);
    const salesFeed = await get('/approved-changes', sales).expect(200);
    expect(salesFeed.body.changes.map((change: { id: string }) => change.id).filter((id: string) => changes.some((change: { id: string }) => change.id === id))).toEqual([clubhouse.id]);
    const salesAlerts = await get('/alerts', sales).expect(200);
    expect(salesAlerts.body.alerts.filter((alert: { change: { id: string } }) => changes.some((change: { id: string }) => change.id === alert.change.id))).toEqual([
      expect.objectContaining({ department: 'SALES', change: expect.objectContaining({ id: clubhouse.id }) }),
    ]);
    const workspaceAlerts = await request(app).get('/api/projects/alerts').set('Cookie', marketing).expect(200);
    expect(workspaceAlerts.body.alerts).toEqual(expect.arrayContaining([
      expect.objectContaining({ change: expect.objectContaining({ id: facade.id, comparison: { project: expect.objectContaining({ id: projectId }) } }) }),
    ]));
    const betaReviewerAlerts = await request(app).get('/api/projects/alerts').set('Cookie', beta).expect(200);
    expect(betaReviewerAlerts.body.alerts.some((alert: { change: { id: string } }) => changes.some((change: { id: string }) => change.id === alert.change.id))).toBe(false);
    const betaAlerts = await request(app).get('/api/projects/alerts').set('Cookie', betaMarketing).expect(200);
    expect(betaAlerts.body.alerts.some((alert: { change: { id: string } }) => changes.some((change: { id: string }) => change.id === alert.change.id))).toBe(false);
    await get('/alerts', betaMarketing).expect(404);
    await get('/approved-changes', betaMarketing).expect(404);
    const alerts = await get('/alerts', marketing).expect(200);
    expect(alerts.body.alerts.length - alertsBefore.body.alerts.length).toBe(2);
    expect(alerts.body.alerts).toEqual(expect.arrayContaining([
      expect.objectContaining({ change: expect.objectContaining({ id: facade.id }), department: 'MARKETING' }),
      expect.objectContaining({ change: expect.objectContaining({ id: clubhouse.id }), department: 'MARKETING' }),
    ]));
    const storedAlerts = await prisma.alert.findMany({ where: { changeId: { in: [facade.id, clubhouse.id, gallery.id] } } });
    expect(storedAlerts.map(alert => [alert.changeId, alert.department])).toEqual(expect.arrayContaining([
      [facade.id, 'MARKETING'], [clubhouse.id, 'MARKETING'], [clubhouse.id, 'SALES'], [clubhouse.id, 'DESIGN'], [clubhouse.id, 'REVIEW'],
    ]));
    expect(storedAlerts).toHaveLength(5);
    const workspaceAfter = await request(app).get('/api/projects/review-queue').set('Cookie', reviewer).expect(200);
    expect(workspaceAfter.body.changes.some((item: { id: string }) => [facade.id, clubhouse.id, gallery.id].includes(item.id))).toBe(false);
    const history = await get('/review-queue', reviewer).expect(200);
    expect(history.body.changes.some((change: { id: string }) => change.id === gallery.id)).toBe(false);
    expect(history.body.history).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: gallery.id, status: 'REJECTED', reviewDecisions: [expect.objectContaining({ comment: 'Confirm the date first.', reviewer: { name: 'Alpha Reviewer' } })] }),
    ]));
    await decide(gallery.id, reviewer, 'APPROVED', 'Changed mind').expect(409);
    const reviewerAlerts = await get('/alerts', reviewer).expect(200);
    const designerAlerts = await get('/alerts', designer).expect(200);
    expect(reviewerAlerts.body.alerts.map((alert: { change: { id: string } }) => alert.change.id)).toContain(clubhouse.id);
    expect(designerAlerts.body.alerts.map((alert: { change: { id: string } }) => alert.change.id)).toContain(clubhouse.id);
    expect(reviewerAlerts.body.alerts.every((alert: { department: string }) => alert.department === 'REVIEW')).toBe(true);
    expect(designerAlerts.body.alerts.every((alert: { department: string }) => alert.department === 'DESIGN')).toBe(true);
  });

  it('uses OpenAI when selected and returns the same validated change structure', async () => {
    vi.stubEnv('AI_PROVIDER', 'openai');
    vi.stubEnv('OPENAI_API_KEY', 'openai-test-key');
    vi.stubEnv('OPENAI_MODEL', undefined);
    const provider = mockProvider();
    const pair = await uploadPair();
    const response = await request(app).post(comparisonPath()).set('Cookie', designer).send(pair).expect(200);
    expect(response.body.comparison).toMatchObject({ status: 'COMPLETED', provider: 'OPENAI', model: 'gpt-6-luna' });
    expect(response.body.comparison.changes).toHaveLength(3);
    expect(String(provider.mock.calls[0][0])).toContain('https://api.openai.com/v1/chat/completions');
  });

  it('rejects hallucinated evidence and retries the same comparison without creating partial changes', async () => {
    useGroq();
    mockProvider([{ ...expectedChanges[0], oldEvidence: 'The facade was glass.' }]);
    const pair = await uploadPair();
    const first = await request(app).post(comparisonPath()).set('Cookie', designer).send(pair).expect(200);
    expect(first.body.comparison).toMatchObject({ status: 'FAILED', retryAvailable: true, changes: [] });
    expect(first.body.comparison.errorMessage).toContain('could not be verified');
    mockProvider();
    const retried = await request(app).post(comparisonPath(first.body.comparison.id) + '/retry').set('Cookie', designer).expect(200);
    expect(retried.body.comparison).toMatchObject({ id: first.body.comparison.id, status: 'COMPLETED', retryAvailable: false });
    expect(retried.body.comparison.changes).toHaveLength(3);
  });

  it('preserves a failed record after a provider rate limit and allows retry', async () => {
    useGroq();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { message: 'rate limit exceeded' } }), {
      status: 429, headers: { 'Content-Type': 'application/json' },
    })));
    const pair = await uploadPair();
    const failed = await request(app).post(comparisonPath()).set('Cookie', designer).send(pair).expect(200);
    expect(failed.body.comparison).toMatchObject({ status: 'FAILED', retryAvailable: true, changes: [] });
    expect(failed.body.comparison.errorMessage).toContain('rate limit');
    mockProvider();
    await prisma.comparison.update({ where: { id: failed.body.comparison.id }, data: { status: 'PROCESSING', updatedAt: new Date(0) } });
    const retried = await request(app).post(comparisonPath(failed.body.comparison.id) + '/retry').set('Cookie', designer).expect(200);
    expect(retried.body.comparison.status).toBe('COMPLETED');
    expect(retried.body.comparison.changes).toHaveLength(3);
  });

  it('keeps a retryable comparison when the provider times out or the key is missing', async () => {
    useGroq();
    const pair = await uploadPair();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new DOMException('The request timed out', 'AbortError'); }));
    const timedOut = await request(app).post(comparisonPath()).set('Cookie', designer).send(pair).expect(200);
    expect(timedOut.body.comparison).toMatchObject({ status: 'FAILED', retryAvailable: true, changes: [] });
    expect(timedOut.body.comparison.errorMessage).toContain('timed out');
    vi.stubEnv('GROQ_API_KEY', '');
    const noKey = mockProvider();
    const failed = await request(app).post(comparisonPath(timedOut.body.comparison.id) + '/retry').set('Cookie', designer).expect(200);
    expect(failed.body.comparison.errorMessage).toContain('API key is not configured');
    expect(noKey).not.toHaveBeenCalled();
    useGroq();
    mockProvider();
    const recovered = await request(app).post(comparisonPath(timedOut.body.comparison.id) + '/retry').set('Cookie', designer).expect(200);
    expect(recovered.body.comparison).toMatchObject({ status: 'COMPLETED', retryAvailable: false });
  });

  it('prevents cross-organisation access, unauthorised comparison runs and invalid version ordering', async () => {
    useGroq();
    const provider = mockProvider();
    const pair = await uploadPair();
    await request(app).post(comparisonPath()).set('Cookie', reviewer).send(pair).expect(403);
    await request(app).post(comparisonPath()).set('Cookie', marketing).send(pair).expect(403);
    await request(app).post(comparisonPath()).set('Cookie', beta).send(pair).expect(404);
    await request(app).post(comparisonPath()).set('Cookie', designer).send({ oldVersionId: pair.newVersionId, newVersionId: pair.oldVersionId }).expect(400);
    await request(app).post(comparisonPath()).set('Cookie', designer).send({ oldVersionId: pair.oldVersionId, newVersionId: randomUUID() }).expect(404);
    expect(provider).not.toHaveBeenCalled();
    const result = await request(app).post(comparisonPath()).set('Cookie', designer).send(pair).expect(200);
    const path = comparisonPath(result.body.comparison.id);
    await request(app).get(path).set('Cookie', marketing).expect(403);
    await request(app).get(path).set('Cookie', beta).expect(404);
    await request(app).post(path + '/retry').set('Cookie', reviewer).expect(403);
    await request(app).get(comparisonPath()).set('Cookie', reviewer).expect(200);
  });

  it('does not run the AI twice when the same version pair is submitted concurrently', async () => {
    useGroq();
    const provider = mockProvider();
    const pair = await uploadPair();
    const [one, two] = await Promise.all([
      request(app).post(comparisonPath()).set('Cookie', designer).send(pair).expect(200),
      request(app).post(comparisonPath()).set('Cookie', designer).send(pair).expect(200),
    ]);
    expect(one.body.comparison.id).toBe(two.body.comparison.id);
    expect(provider).toHaveBeenCalledTimes(1);
    const saved = await request(app).get(comparisonPath(one.body.comparison.id)).set('Cookie', designer).expect(200);
    expect(saved.body.comparison).toMatchObject({ status: 'COMPLETED' });
    expect(saved.body.comparison.changes).toHaveLength(3);
  });
});
