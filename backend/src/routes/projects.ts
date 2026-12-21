import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { prisma } from '../db/client.js';
import { requirePermission, requireSession, signedInUser } from '../auth/session.js';
import { MAX_DOCUMENT_BYTES } from '../documents/document-text.js';
import { downloadDocumentVersion, listDocumentVersions, uploadDocumentVersion, viewDocumentVersion } from '../documents/document-versions.js';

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

router.get('/:projectId/review-queue', requirePermission('review_changes'), async (request, response) => {
  const { organizationId } = signedInUser(request);
  const projectId: string = response.locals.project.id;
  const changes = await prisma.change.findMany({
    where: { organizationId, status: 'PENDING', comparison: { projectId } },
    select: { id: true, field: true, oldValue: true, newValue: true, status: true },
    orderBy: { createdAt: 'asc' },
  });
  response.json({ changes });
});

export default router;
