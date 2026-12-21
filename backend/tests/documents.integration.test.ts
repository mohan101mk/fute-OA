import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { prisma } from '../src/db/client.js';

let projectId: string;
let designerCookie: string;
let reviewerCookie: string;
let marketingCookie: string;
let betaCookie: string;
const sessions: string[] = [];
const sampleTxt = new URL('../../samples/alpha-cedar-heights-v1.txt', import.meta.url);
const samplePdf = new URL('../../samples/alpha-cedar-heights-v2.pdf', import.meta.url);
const sampleTxt2 = new URL('../../samples/alpha-cedar-heights-v2.txt', import.meta.url);

async function login(organization: string, email: string, key: string) {
  const password = process.env[key];
  if (!password) throw new Error('Missing ' + key);
  const response = await request(app).post('/api/auth/login').send({ organization, email, password }).expect(200);
  const headers = response.headers['set-cookie'];
  if (!Array.isArray(headers) || !headers.length) throw new Error('Expected session cookie.');
  const cookie = headers[0].split(';')[0];
  sessions.push(cookie);
  return cookie;
}

function upload(cookie: string, content: Buffer, filename: string, contentType = 'text/plain') {
  return request(app).post('/api/projects/' + projectId + '/versions')
    .set('Cookie', cookie)
    .attach('file', content, { filename, contentType });
}

function versionPath(versionId: string) {
  return '/api/projects/' + projectId + '/versions/' + versionId;
}

beforeAll(async () => {
  const organization = await prisma.organization.findUniqueOrThrow({ where: { slug: 'alpha' } });
  const project = await prisma.project.create({
    data: { organizationId: organization.id, name: 'Upload verification ' + randomUUID() },
  });
  projectId = project.id;
  designerCookie = await login('alpha', 'designer@alpha.example', 'SEED_ALPHA_DESIGNER_PASSWORD');
  reviewerCookie = await login('alpha', 'reviewer@alpha.example', 'SEED_ALPHA_REVIEWER_PASSWORD');
  marketingCookie = await login('alpha', 'marketing@alpha.example', 'SEED_ALPHA_MARKETING_PASSWORD');
  betaCookie = await login('beta', 'reviewer@beta.example', 'SEED_BETA_REVIEWER_PASSWORD');
}, 20000);

afterAll(async () => {
  try {
    for (const cookie of sessions) await request(app).post('/api/auth/logout').set('Cookie', cookie);
    if (projectId) {
      await prisma.documentVersion.deleteMany({ where: { projectId } });
      await prisma.project.delete({ where: { id: projectId } });
    }
  } finally {
    await prisma.$disconnect();
  }
});

describe('Document versions', () => {
  it('stores TXT and text-based PDF versions, extracts text and preserves original bytes', async () => {
    const original = await readFile(sampleTxt);
    const pdf = await readFile(samplePdf);
    const first = await upload(designerCookie, original, 'cedar-v1.txt').expect(201);
    const second = await upload(designerCookie, pdf, 'cedar-v2.pdf', 'application/pdf').expect(201);
    expect(first.body.version).toMatchObject({ versionNumber: 1, fileName: 'cedar-v1.txt', mimeType: 'text/plain', uploadedBy: { name: 'Alpha Designer' } });
    expect(second.body.version).toMatchObject({ versionNumber: 2, fileName: 'cedar-v2.pdf', mimeType: 'application/pdf' });
    const history = await request(app).get('/api/projects/' + projectId + '/versions').set('Cookie', reviewerCookie).expect(200);
    expect(history.body.versions.map((version: { versionNumber: number }) => version.versionNumber)).toEqual([2, 1]);

    const v1 = await request(app).get(versionPath(first.body.version.id)).set('Cookie', reviewerCookie).expect(200);
    const v2 = await request(app).get(versionPath(second.body.version.id)).set('Cookie', reviewerCookie).expect(200);
    expect(v1.body.version.extractedText).toBe(original.toString('utf8').trim());
    const revised = await readFile(sampleTxt2, 'utf8');
    expect(v2.body.version.extractedText.replace(/\s+/g, ' ')).toBe(revised.trim().replace(/\s+/g, ' '));

    const textDownload = await request(app).get(versionPath(first.body.version.id) + '/download').set('Cookie', reviewerCookie).expect(200);
    expect(Buffer.from(textDownload.text)).toEqual(original);
    const pdfDownload = await request(app).get(versionPath(second.body.version.id) + '/download').set('Cookie', reviewerCookie).buffer(true).expect(200);
    expect(pdfDownload.headers['content-type']).toContain('application/pdf');
    expect(pdfDownload.headers['content-disposition']).toContain('cedar-v2.pdf');
    expect(pdfDownload.body).toEqual(pdf);
  });

  it('rejects unsupported, empty, invalid, scanned, encrypted and oversized files without saving versions', async () => {
    const before = await prisma.documentVersion.count({ where: { projectId } });
    await upload(designerCookie, Buffer.from('x'), 'unsupported.docx', 'application/octet-stream').expect(415);
    await upload(designerCookie, Buffer.from('   \n'), 'empty.txt').expect(400);
    await upload(designerCookie, Buffer.from([0xff, 0x00]), 'binary.txt').expect(400);
    await upload(designerCookie, Buffer.from('not a pdf'), 'faked.pdf', 'application/pdf').expect(400);
    await upload(designerCookie, Buffer.from('%PDF-1.7\ninvalid document'), 'broken.pdf', 'application/pdf').expect(400);
    const encrypted = await readFile(new URL('./fixtures/encrypted-sample.pdf', import.meta.url));
    const passwordResponse = await upload(designerCookie, encrypted, 'encrypted.pdf', 'application/pdf').expect(400);
    expect(passwordResponse.body.error).toContain('Password-protected');
    const encryptedWithoutPassword = await readFile(new URL('./fixtures/encrypted-without-user-password.pdf', import.meta.url));
    const encryptedResponse = await upload(designerCookie, encryptedWithoutPassword, 'encrypted-unlocked.pdf', 'application/pdf').expect(400);
    expect(encryptedResponse.body.error).toContain('Encrypted PDFs');
    const scanned = await readFile(new URL('./fixtures/scanned-sample.pdf', import.meta.url));
    const scanResponse = await upload(designerCookie, scanned, 'scanned.pdf', 'application/pdf').expect(400);
    expect(scanResponse.body.error).toContain('no extractable text');
    await upload(designerCookie, Buffer.alloc(5 * 1024 * 1024 + 1, 'x'), 'oversize.txt').expect(413);
    await request(app).post('/api/projects/' + projectId + '/versions').set('Cookie', designerCookie).expect(400);
    expect(await prisma.documentVersion.count({ where: { projectId } })).toBe(before);
  });

  it('enforces upload and read permissions and organisation isolation on documents', async () => {
    const content = await readFile(sampleTxt);
    await upload(reviewerCookie, content, 'cedar.txt').expect(403);
    await upload(marketingCookie, content, 'cedar.txt').expect(403);
    await upload(betaCookie, content, 'cedar.txt').expect(404);
    const uploaded = await upload(designerCookie, content, 'cedar.txt').expect(201);
    const path = versionPath(uploaded.body.version.id);
    await request(app).get(path).set('Cookie', marketingCookie).expect(403);
    await request(app).get(path + '/download').set('Cookie', marketingCookie).expect(403);
    await request(app).get(path).set('Cookie', betaCookie).expect(404);
    await request(app).get(path + '/download').set('Cookie', betaCookie).expect(404);
    await request(app).get(path).set('Cookie', designerCookie).expect(200);
  });

  it('assigns unique sequential versions to concurrent uploads', async () => {
    const before = await prisma.documentVersion.count({ where: { projectId } });
    const [first, second] = await Promise.all([
      upload(designerCookie, Buffer.from('Concurrent version A'), 'concurrent-a.txt').expect(201),
      upload(designerCookie, Buffer.from('Concurrent version B'), 'concurrent-b.txt').expect(201),
    ]);
    expect([first.body.version.versionNumber, second.body.version.versionNumber].sort((a, b) => a - b)).toEqual([before + 1, before + 2]);
    const history = await request(app).get('/api/projects/' + projectId + '/versions').set('Cookie', reviewerCookie).expect(200);
    expect(history.body.versions).toHaveLength(before + 2);
  });
});
