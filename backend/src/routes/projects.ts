import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { prisma } from '../db/client.js';
import { requirePermission, requireSession, signedInUser } from '../auth/session.js';
import { MAX_DOCUMENT_BYTES } from '../documents/document-text.js';
import { downloadDocumentVersion, listDocumentVersions, uploadDocumentVersion, viewDocumentVersion } from '../documents/document-versions.js';
import { getComparison, listComparisons, retryComparison, startComparison } from '../ai/comparisons.js';
import { approvedChanges, decideChange, departmentAlerts, pendingWorkspaceReviews, reviewQueue } from '../reviews/changes.js';

const router = Router();
router.use(requireSession);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1, fields: 0, parts: 2 } });

const projectSelect = { id: true, name: true, description: true, createdAt: true } as const;

router.get('/', async (request, response) => {
  const { organizationId } = signedInUser(request);
  const projects = await prisma.project.findMany({
    where: { organizationId },
    select: projectSelect,
    orderBy: { name: 'asc' },
  });
  response.json({ projects });
});

router.get('/review-queue', requirePermission('review_changes'), async (request, response) => {
  const { organizationId } = signedInUser(request);
  response.json({ changes: await pendingWorkspaceReviews(organizationId), history: [] });
});

router.get('/alerts', requirePermission('view_alerts'), async (request, response) => {
  const { organizationId, department } = signedInUser(request);
  response.json({ alerts: await departmentAlerts({ organizationId }, department) });
});

// Every project endpoint looks up the project within the authenticated tenant.
router.param('projectId', async (request, response, next, projectId) => {
  const parsedId = z.uuid().safeParse(projectId);
  if (!parsedId.success) {
    response.status(404).json({ error: 'Project not found.' });
    return;
  }

  const { organizationId } = signedInUser(request);
  const project = await prisma.project.findUnique({
    where: { organizationId_id: { organizationId, id: parsedId.data } },
    select: projectSelect,
  });
  if (!project) {
    response.status(404).json({ error: 'Project not found.' });
    return;
  }

  response.locals.project = project;
  next();
});

router.get('/:projectId', (_request, response) => {
  response.json({ project: response.locals.project });
});

router.get('/:projectId/versions', requirePermission('view_documents'), async (request, response) => {
  const { organizationId } = signedInUser(request);
  const projectId: string = response.locals.project.id;
  const versions = await listDocumentVersions({ organizationId, projectId });
  response.json({ versions });
});

router.post('/:projectId/versions', requirePermission('upload_documents'), upload.single('file'), async (request, response) => {
  const { organizationId, id: uploadedById } = signedInUser(request);
  const projectId: string = response.locals.project.id;
  if (!request.file) {
    response.status(400).json({ error: 'Choose a TXT or PDF file to upload.' });
    return;
  }
  const version = await uploadDocumentVersion({ organizationId, projectId }, uploadedById, request.file);
  response.status(201).json({ version });
});

router.get('/:projectId/versions/:versionId', requirePermission('view_documents'), async (request, response) => {
  const { organizationId } = signedInUser(request);
  const projectId: string = response.locals.project.id;
  const id = z.uuid().safeParse(request.params.versionId);
  const version = id.success ? await viewDocumentVersion({ organizationId, projectId }, id.data) : null;
  if (!version) {
    response.status(404).json({ error: 'Document version not found.' });
    return;
  }
  response.json({ version });
});

router.get('/:projectId/versions/:versionId/download', requirePermission('view_documents'), async (request, response) => {
  const { organizationId } = signedInUser(request);
  const projectId: string = response.locals.project.id;
  const id = z.uuid().safeParse(request.params.versionId);
  const version = id.success ? await downloadDocumentVersion({ organizationId, projectId }, id.data) : null;
  if (!version) {
    response.status(404).json({ error: 'Document version not found.' });
    return;
  }
  response.attachment(version.fileName);
  response.type(version.mimeType);
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.send(Buffer.from(version.fileContent));
});

const versionPairSchema = z.object({ oldVersionId: z.uuid(), newVersionId: z.uuid() });

router.get('/:projectId/comparisons', requirePermission('view_pending_changes'), async (request, response) => {
  const { organizationId } = signedInUser(request);
  const projectId: string = response.locals.project.id;
  response.json({ comparisons: await listComparisons({ organizationId, projectId }) });
});

router.post('/:projectId/comparisons', requirePermission('run_comparison'), async (request, response) => {
  const { organizationId, id: createdById } = signedInUser(request);
  const projectId: string = response.locals.project.id;
  const pair = versionPairSchema.safeParse(request.body);
  if (!pair.success) {
    response.status(400).json({ error: 'Select a valid original and revised document version.' });
    return;
  }
  const comparison = await startComparison({ organizationId, projectId }, createdById, pair.data);
  response.json({ comparison });
});

router.get('/:projectId/comparisons/:comparisonId', requirePermission('view_pending_changes'), async (request, response) => {
  const { organizationId } = signedInUser(request);
  const projectId: string = response.locals.project.id;
  const id = z.uuid().safeParse(request.params.comparisonId);
  if (!id.success) {
    response.status(404).json({ error: 'Comparison not found.' });
    return;
  }
  response.json({ comparison: await getComparison({ organizationId, projectId }, id.data) });
});

router.post('/:projectId/comparisons/:comparisonId/retry', requirePermission('run_comparison'), async (request, response) => {
  const { organizationId } = signedInUser(request);
  const projectId: string = response.locals.project.id;
  const id = z.uuid().safeParse(request.params.comparisonId);
  if (!id.success) {
    response.status(404).json({ error: 'Comparison not found.' });
    return;
  }
  response.json({ comparison: await retryComparison({ organizationId, projectId }, id.data) });
});

router.get('/:projectId/review-queue', requirePermission('review_changes'), async (request, response) => {
  const { organizationId } = signedInUser(request);
  const projectId: string = response.locals.project.id;
  response.json(await reviewQueue({ organizationId, projectId }));
});

const decisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  comment: z.string().trim().min(1).max(2000),
});

router.post('/:projectId/changes/:changeId/decision', requirePermission('review_changes'), async (request, response) => {
  const { organizationId, id: reviewerId } = signedInUser(request);
  const projectId: string = response.locals.project.id;
  const id = z.uuid().safeParse(request.params.changeId);
  if (!id.success) {
    response.status(404).json({ error: 'Change not found.' });
    return;
  }
  const input = decisionSchema.safeParse(request.body);
  if (!input.success) {
    response.status(400).json({ error: 'Choose approve or reject and enter a comment (up to 2,000 characters).' });
    return;
  }
  const change = await decideChange({ organizationId, projectId }, reviewerId, id.data, input.data.decision, input.data.comment);
  response.json({ change });
});

router.get('/:projectId/approved-changes', requirePermission('view_approved_changes'), async (request, response) => {
  const { organizationId, department, role } = signedInUser(request);
  const projectId: string = response.locals.project.id;
  const filter = role === 'MARKETING' || role === 'SALES' ? department : undefined;
  response.json({ changes: await approvedChanges({ organizationId, projectId }, filter) });
});

router.get('/:projectId/alerts', requirePermission('view_alerts'), async (request, response) => {
  const { organizationId, department } = signedInUser(request);
  const projectId: string = response.locals.project.id;
  response.json({ alerts: await departmentAlerts({ organizationId, projectId }, department) });
});

export default router;
