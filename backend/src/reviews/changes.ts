import type { Department, Prisma, ReviewOutcome } from '@prisma/client';
import { prisma } from '../db/client.js';

type ProjectScope = { organizationId: string; projectId: string };
type ReviewScope = { organizationId: string; projectId?: string };

export class ReviewInputError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export const changeSelect = {
  id: true, field: true, oldValue: true, newValue: true, oldEvidence: true, newEvidence: true,
  affectedDepartments: true, suggestedAction: true, impactInferred: true, impactNote: true, status: true,
  reviewDecisions: {
    select: { id: true, decision: true, comment: true, createdAt: true, reviewer: { select: { name: true } } },
  },
} as const satisfies Prisma.ChangeSelect;

const projectChangeSelect = {
  ...changeSelect,
  comparison: {
    select: {
      project: { select: { id: true, name: true } },
      oldVersion: { select: { versionNumber: true } },
      newVersion: { select: { versionNumber: true } },
    },
  },
} as const satisfies Prisma.ChangeSelect;

function projectChanges({ organizationId, projectId }: ReviewScope): Prisma.ChangeWhereInput {
  return { organizationId, comparison: { projectId, status: 'COMPLETED' } };
}

export async function reviewQueue(scope: ProjectScope) {
  const changes = await prisma.change.findMany({
    where: projectChanges(scope),
    select: projectChangeSelect,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  return {
    changes: changes.filter(change => change.status === 'PENDING'),
    history: changes.filter(change => change.status !== 'PENDING')
      .sort((a, b) => (b.reviewDecisions[0]?.createdAt.getTime() ?? 0) - (a.reviewDecisions[0]?.createdAt.getTime() ?? 0)),
  };
}

export function pendingWorkspaceReviews(organizationId: string) {
  return prisma.change.findMany({
    where: { ...projectChanges({ organizationId }), status: 'PENDING' },
    select: projectChangeSelect,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
}

export async function decideChange(scope: ProjectScope, reviewerId: string, changeId: string, decision: ReviewOutcome, comment: string) {
  const where = { ...projectChanges(scope), id: changeId };
  return prisma.$transaction(async tx => {
    const change = await tx.change.findFirst({ where, select: { field: true, oldValue: true, newValue: true, affectedDepartments: true } });
    if (!change) throw new ReviewInputError('Change not found.', 404);

    // PostgreSQL rechecks the pending predicate after a concurrent writer commits.
    const updated = await tx.change.updateMany({ where: { ...where, status: 'PENDING' }, data: { status: decision } });
    if (!updated.count) throw new ReviewInputError('This change has already been reviewed. Refresh to see the decision.', 409);

    await tx.reviewDecision.create({
      data: { organizationId: scope.organizationId, changeId, reviewerId, decision, comment },
    });
    if (decision === 'APPROVED' && change.affectedDepartments.length) {
      await tx.alert.createMany({
        data: [...new Set(change.affectedDepartments)].map(department => ({
          organizationId: scope.organizationId, changeId, department,
          message: `${change.field} changed from ${change.oldValue} to ${change.newValue}.`,
        })),
      });
    }
    return tx.change.findFirstOrThrow({ where, select: projectChangeSelect });
  });
}

export function approvedChanges(scope: ProjectScope, department?: Department) {
  return prisma.change.findMany({
    where: {
      ...projectChanges(scope), status: 'APPROVED',
      ...(department ? { affectedDepartments: { has: department } } : {}),
    },
    select: projectChangeSelect,
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
  });
}

export function departmentAlerts(scope: { organizationId: string; projectId?: string }, department: Department) {
  return prisma.alert.findMany({
    where: {
      organizationId: scope.organizationId, department,
      change: { status: 'APPROVED', comparison: { status: 'COMPLETED', projectId: scope.projectId } },
    },
    select: {
      id: true, department: true, message: true, createdAt: true,
      change: { select: { id: true, field: true, suggestedAction: true, comparison: { select: { project: { select: { id: true, name: true } } } } } },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
  });
}
