import { prisma } from '../db/client.js';
import { AI_TIMEOUT_MS, ComparisonFailure, compareBriefs, readProviderConfig, type ProviderConfig } from './provider.js';

type ProjectScope = { organizationId: string; projectId: string };
type VersionPair = { oldVersionId: string; newVersionId: string };

export class ComparisonInputError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const PROCESSING_LEASE_MS = AI_TIMEOUT_MS * 2;
const comparisonSelect = {
  id: true,
  status: true,
  provider: true,
  model: true,
  inputTokens: true,
  outputTokens: true,
  errorMessage: true,
  createdAt: true,
  updatedAt: true,
  oldVersion: { select: { id: true, versionNumber: true, fileName: true } },
  newVersion: { select: { id: true, versionNumber: true, fileName: true } },
  changes: {
    orderBy: { field: 'asc' },
    select: {
      id: true, field: true, oldValue: true, newValue: true, oldEvidence: true, newEvidence: true,
      affectedDepartments: true, suggestedAction: true, impactInferred: true, impactNote: true, status: true,
    },
  },
} as const;

function retryAvailable(status: string, updatedAt: Date) {
  return status === 'FAILED' || status === 'PENDING' ||
    (status === 'PROCESSING' && updatedAt.getTime() <= Date.now() - PROCESSING_LEASE_MS);
}

export async function listComparisons(scope: ProjectScope) {
  const comparisons = await prisma.comparison.findMany({
    where: scope, select: comparisonSelect, orderBy: { createdAt: 'desc' },
  });
  return comparisons.map(comparison => ({ ...comparison, retryAvailable: retryAvailable(comparison.status, comparison.updatedAt) }));
}

export async function getComparison(scope: ProjectScope, comparisonId: string) {
  const comparison = await prisma.comparison.findFirst({ where: { ...scope, id: comparisonId }, select: comparisonSelect });
  if (!comparison) throw new ComparisonInputError('Comparison not found.', 404);
  return { ...comparison, retryAvailable: retryAvailable(comparison.status, comparison.updatedAt) };
}

async function executeComparison(scope: ProjectScope, comparisonId: string, retry: boolean) {
  let config: ProviderConfig | null = null;
  let configError: unknown = null;
  try {
    config = readProviderConfig();
  } catch (error) {
    configError = error;
  }

  const claimedAt = new Date();
  const staleAt = new Date(claimedAt.getTime() - PROCESSING_LEASE_MS);
  const allowed = retry
    ? [{ status: 'PENDING' as const }, { status: 'FAILED' as const }, { status: 'PROCESSING' as const, updatedAt: { lte: staleAt } }]
    : [{ status: 'PENDING' as const }];

  // A conditional update claims the comparison once, even with concurrent requests.
  const claim = await prisma.comparison.updateMany({
    where: { ...scope, id: comparisonId, OR: allowed },
    data: { status: 'PROCESSING', provider: config?.provider ?? null, model: config?.model ?? null, inputTokens: null, outputTokens: null, errorMessage: null, updatedAt: claimedAt },
  });
  if (claim.count === 0) return getComparison(scope, comparisonId);

  const ownedAttempt = { ...scope, id: comparisonId, status: 'PROCESSING' as const, updatedAt: claimedAt };
  try {
    if (!config) throw configError;
    const source = await prisma.comparison.findFirstOrThrow({
      where: { ...scope, id: comparisonId },
      select: { oldVersion: { select: { extractedText: true } }, newVersion: { select: { extractedText: true } } },
    });

    const result = await compareBriefs(config, source.oldVersion.extractedText, source.newVersion.extractedText);

    // Publish validated changes and completion together. An expired attempt cannot overwrite a retried one.
    await prisma.$transaction(async tx => {
      const completed = await tx.comparison.updateMany({
        where: ownedAttempt,
        data: { status: 'COMPLETED', inputTokens: result.inputTokens, outputTokens: result.outputTokens, errorMessage: null },
      });
      if (completed.count && result.changes.length) {
        await tx.change.createMany({
          data: result.changes.map(change => ({ ...change, organizationId: scope.organizationId, comparisonId })),
        });
      }
    });
  } catch (error) {
    const errorMessage = error instanceof ComparisonFailure ? error.message : 'The comparison could not be completed. Retry the comparison.';
    await prisma.comparison.updateMany({ where: ownedAttempt, data: { status: 'FAILED', errorMessage } });
  }

  return getComparison(scope, comparisonId);
}

export async function startComparison(scope: ProjectScope, createdById: string, pair: VersionPair) {
  if (pair.oldVersionId === pair.newVersionId) throw new ComparisonInputError('Select two different document versions.');
  const versions = await prisma.documentVersion.findMany({
    where: { ...scope, id: { in: [pair.oldVersionId, pair.newVersionId] } },
    select: { id: true, versionNumber: true, extractedText: true },
  });
  const original = versions.find(version => version.id === pair.oldVersionId);
  const revised = versions.find(version => version.id === pair.newVersionId);
  if (!original || !revised) throw new ComparisonInputError('Document version not found.', 404);
  if (original.versionNumber >= revised.versionNumber) throw new ComparisonInputError('The revised version must be newer than the original.');
  if (!original.extractedText.trim() || !revised.extractedText.trim()) throw new ComparisonInputError('Both versions must have usable text.');

  const identity = { ...scope, ...pair };
  await prisma.comparison.createMany({
    data: { ...identity, createdById },
    skipDuplicates: true,
  });
  const comparison = await prisma.comparison.findUniqueOrThrow({
    where: { organizationId_projectId_oldVersionId_newVersionId: identity },
    select: { id: true },
  });

  return executeComparison(scope, comparison.id, false);
}

export function retryComparison(scope: ProjectScope, comparisonId: string) {
  return executeComparison(scope, comparisonId, true);
}
