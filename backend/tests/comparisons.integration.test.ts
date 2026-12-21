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
}, 20000);

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

afterAll(async () => {
  try {
    for (const cookie of cookies) await request(app).post('/api/auth/logout').set('Cookie', cookie);
    if (projectId) {
      await prisma.change.deleteMany({ where: { comparison: { projectId } } });
      await prisma.comparison.deleteMany({ where: { projectId } });
      await prisma.documentVersion.deleteMany({ where: { projectId } });
      await prisma.project.delete({ where: { id: projectId } });
    }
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

  it('uses OpenAI when selected and returns the same validated change structure', async () => {
    vi.stubEnv('AI_PROVIDER', 'openai');
    vi.stubEnv('OPENAI_API_KEY', 'openai-test-key');
    vi.stubEnv('OPENAI_MODEL', 'gpt-4o-mini');
    const provider = mockProvider();
    const pair = await uploadPair();
    const response = await request(app).post(comparisonPath()).set('Cookie', designer).send(pair).expect(200);
    expect(response.body.comparison).toMatchObject({ status: 'COMPLETED', provider: 'OPENAI', model: 'gpt-4o-mini' });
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
