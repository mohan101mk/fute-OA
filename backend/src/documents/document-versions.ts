import { prisma } from '../db/client.js';
import { parseDocument } from './document-text.js';

export const documentSummary = {
  id: true,
  versionNumber: true,
  fileName: true,
  mimeType: true,
  createdAt: true,
  uploadedBy: { select: { name: true } },
} as const;

type ProjectScope = { organizationId: string; projectId: string };

export function listDocumentVersions(scope: ProjectScope) {
  return prisma.documentVersion.findMany({
    where: scope,
    select: documentSummary,
    orderBy: { versionNumber: 'desc' },
  });
}

export async function uploadDocumentVersion(scope: ProjectScope, uploadedById: string, file: Express.Multer.File) {
  const document = await parseDocument(file);

  return prisma.$transaction(async (tx) => {
    // Serialize uploads to this project so concurrent requests cannot choose the same version.
    await tx.$queryRaw`SELECT id FROM projects WHERE "organizationId" = ${scope.organizationId}::uuid AND id = ${scope.projectId}::uuid FOR UPDATE`;
    const latest = await tx.documentVersion.aggregate({ where: scope, _max: { versionNumber: true } });
    return tx.documentVersion.create({
      data: { ...scope, ...document, uploadedById, versionNumber: (latest._max.versionNumber ?? 0) + 1 },
      select: documentSummary,
    });
  });
}

export function viewDocumentVersion(scope: ProjectScope, versionId: string) {
  return prisma.documentVersion.findUnique({
    where: { organizationId_projectId_id: { ...scope, id: versionId } },
    select: { ...documentSummary, extractedText: true },
  });
}

export function downloadDocumentVersion(scope: ProjectScope, versionId: string) {
  return prisma.documentVersion.findUnique({
    where: { organizationId_projectId_id: { ...scope, id: versionId } },
    select: { fileName: true, mimeType: true, fileContent: true },
  });
}
