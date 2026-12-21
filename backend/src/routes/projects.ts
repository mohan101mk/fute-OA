import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/client.js';
import { requirePermission, requireSession, signedInUser } from '../auth/session.js';

const router = Router();
router.use(requireSession);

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
  const versions = await prisma.documentVersion.findMany({
    where: { organizationId, projectId },
    select: { id: true, versionNumber: true, fileName: true, createdAt: true, uploadedBy: { select: { name: true } } },
    orderBy: { versionNumber: 'desc' },
  });
  response.json({ versions });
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
