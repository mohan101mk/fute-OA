-- CreateEnum
CREATE TYPE "Role" AS ENUM ('DESIGNER', 'REVIEWER', 'MARKETING', 'SALES');

-- CreateEnum
CREATE TYPE "Department" AS ENUM ('DESIGN', 'REVIEW', 'MARKETING', 'SALES');

-- CreateEnum
CREATE TYPE "ComparisonStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "ChangeStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ReviewOutcome" AS ENUM ('APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "AiProvider" AS ENUM ('GROQ', 'OPENAI');

-- CreateTable
CREATE TABLE "organizations" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "branding" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "department" "Department" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_versions" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileContent" BYTEA NOT NULL,
    "extractedText" TEXT NOT NULL,
    "uploadedById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comparisons" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "oldVersionId" UUID NOT NULL,
    "newVersionId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "status" "ComparisonStatus" NOT NULL DEFAULT 'PENDING',
    "provider" "AiProvider",
    "model" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "comparisons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "changes" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "comparisonId" UUID NOT NULL,
    "field" TEXT NOT NULL,
    "oldValue" TEXT NOT NULL,
    "newValue" TEXT NOT NULL,
    "oldEvidence" TEXT NOT NULL,
    "newEvidence" TEXT NOT NULL,
    "affectedDepartments" "Department"[],
    "suggestedAction" TEXT NOT NULL,
    "impactInferred" BOOLEAN NOT NULL,
    "impactNote" TEXT,
    "status" "ChangeStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_decisions" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "changeId" UUID NOT NULL,
    "reviewerId" UUID NOT NULL,
    "decision" "ReviewOutcome" NOT NULL,
    "comment" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "review_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alerts" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "changeId" UUID NOT NULL,
    "department" "Department" NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organizations_slug_key" ON "organizations"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "users_organizationId_id_key" ON "users"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "users_organizationId_email_key" ON "users"("organizationId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "projects_organizationId_id_key" ON "projects"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_organizationId_name_key" ON "projects"("organizationId", "name");

-- CreateIndex
CREATE INDEX "document_versions_organizationId_uploadedById_idx" ON "document_versions"("organizationId", "uploadedById");

-- CreateIndex
CREATE UNIQUE INDEX "document_versions_organizationId_projectId_id_key" ON "document_versions"("organizationId", "projectId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "document_versions_organizationId_projectId_versionNumber_key" ON "document_versions"("organizationId", "projectId", "versionNumber");

-- CreateIndex
CREATE INDEX "comparisons_organizationId_createdById_idx" ON "comparisons"("organizationId", "createdById");

-- CreateIndex
CREATE INDEX "comparisons_organizationId_projectId_newVersionId_idx" ON "comparisons"("organizationId", "projectId", "newVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "comparisons_organizationId_id_key" ON "comparisons"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "comparisons_organizationId_projectId_oldVersionId_newVersio_key" ON "comparisons"("organizationId", "projectId", "oldVersionId", "newVersionId");

-- CreateIndex
CREATE INDEX "changes_organizationId_comparisonId_idx" ON "changes"("organizationId", "comparisonId");

-- CreateIndex
CREATE INDEX "changes_organizationId_status_idx" ON "changes"("organizationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "changes_organizationId_id_key" ON "changes"("organizationId", "id");

-- CreateIndex
CREATE INDEX "review_decisions_organizationId_reviewerId_idx" ON "review_decisions"("organizationId", "reviewerId");

-- CreateIndex
CREATE UNIQUE INDEX "review_decisions_organizationId_changeId_key" ON "review_decisions"("organizationId", "changeId");

-- CreateIndex
CREATE INDEX "alerts_organizationId_department_createdAt_idx" ON "alerts"("organizationId", "department", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "alerts_organizationId_changeId_department_key" ON "alerts"("organizationId", "changeId", "department");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_tokenHash_key" ON "sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "sessions_organizationId_userId_idx" ON "sessions"("organizationId", "userId");

-- CreateIndex
CREATE INDEX "sessions_expiresAt_idx" ON "sessions"("expiresAt");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_organizationId_projectId_fkey" FOREIGN KEY ("organizationId", "projectId") REFERENCES "projects"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_organizationId_uploadedById_fkey" FOREIGN KEY ("organizationId", "uploadedById") REFERENCES "users"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comparisons" ADD CONSTRAINT "comparisons_organizationId_projectId_fkey" FOREIGN KEY ("organizationId", "projectId") REFERENCES "projects"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comparisons" ADD CONSTRAINT "comparisons_organizationId_projectId_oldVersionId_fkey" FOREIGN KEY ("organizationId", "projectId", "oldVersionId") REFERENCES "document_versions"("organizationId", "projectId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comparisons" ADD CONSTRAINT "comparisons_organizationId_projectId_newVersionId_fkey" FOREIGN KEY ("organizationId", "projectId", "newVersionId") REFERENCES "document_versions"("organizationId", "projectId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comparisons" ADD CONSTRAINT "comparisons_organizationId_createdById_fkey" FOREIGN KEY ("organizationId", "createdById") REFERENCES "users"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "changes" ADD CONSTRAINT "changes_organizationId_comparisonId_fkey" FOREIGN KEY ("organizationId", "comparisonId") REFERENCES "comparisons"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_decisions" ADD CONSTRAINT "review_decisions_organizationId_changeId_fkey" FOREIGN KEY ("organizationId", "changeId") REFERENCES "changes"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_decisions" ADD CONSTRAINT "review_decisions_organizationId_reviewerId_fkey" FOREIGN KEY ("organizationId", "reviewerId") REFERENCES "users"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_organizationId_changeId_fkey" FOREIGN KEY ("organizationId", "changeId") REFERENCES "changes"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_organizationId_userId_fkey" FOREIGN KEY ("organizationId", "userId") REFERENCES "users"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Enforce workflow invariants that Prisma cannot express in its schema.
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_positive_version" CHECK ("versionNumber" > 0);
ALTER TABLE "comparisons" ADD CONSTRAINT "comparisons_distinct_versions" CHECK ("oldVersionId" <> "newVersionId");
ALTER TABLE "changes" ADD CONSTRAINT "changes_has_departments" CHECK ("affectedDepartments" IS NOT NULL AND cardinality("affectedDepartments") > 0);
ALTER TABLE "review_decisions" ADD CONSTRAINT "review_decisions_nonempty_comment" CHECK (length(btrim("comment")) > 0);
