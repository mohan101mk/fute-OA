import 'dotenv/config';
import { Department, Role } from '@prisma/client';
import { hash } from 'bcryptjs';
import { prisma } from './client.js';

const organizations = [
  {
    name: 'Alpha',
    slug: 'alpha',
    branding: { primaryColor: '#0f766e' },
    project: 'Cedar Heights',
    users: [
      {
        name: 'Alpha Designer',
        email: 'designer@alpha.example',
        role: Role.DESIGNER,
        department: Department.DESIGN,
        passwordKey: 'SEED_ALPHA_DESIGNER_PASSWORD',
      },
      {
        name: 'Alpha Reviewer',
        email: 'reviewer@alpha.example',
        role: Role.REVIEWER,
        department: Department.REVIEW,
        passwordKey: 'SEED_ALPHA_REVIEWER_PASSWORD',
      },
      {
        name: 'Alpha Marketing',
        email: 'marketing@alpha.example',
        role: Role.MARKETING,
        department: Department.MARKETING,
        passwordKey: 'SEED_ALPHA_MARKETING_PASSWORD',
      },
    ],
  },
  {
    name: 'Beta',
    slug: 'beta',
    branding: { primaryColor: '#1d4ed8' },
    project: 'Maple Court',
    users: [
      {
        name: 'Beta Reviewer',
        email: 'reviewer@beta.example',
        role: Role.REVIEWER,
        department: Department.REVIEW,
        passwordKey: 'SEED_BETA_REVIEWER_PASSWORD',
      },
    ],
  },
];

async function seed() {
  const configuredOrganizations = await Promise.all(organizations.map(async (organization) => {
    const users = await Promise.all(organization.users.map(async (user) => {
      const password = process.env[user.passwordKey];
      if (!password || password.length < 12 || Buffer.byteLength(password) > 72) {
        throw new Error(`${user.passwordKey} must contain at least 12 characters and at most 72 bytes.`);
      }

      return {
        name: user.name,
        email: user.email,
        role: user.role,
        department: user.department,
        passwordHash: await hash(password, 12),
      };
    }));

    return { ...organization, users };
  }));

  await prisma.$transaction(async (tx) => {
    for (const { project, users, ...organization } of configuredOrganizations) {
      const savedOrganization = await tx.organization.upsert({
        where: { slug: organization.slug },
        create: organization,
        update: {},
      });

      await tx.project.upsert({
        where: { organizationId_name: { organizationId: savedOrganization.id, name: project } },
        create: {
          organizationId: savedOrganization.id,
          name: project,
          description: 'Fictional real-estate project',
        },
        update: {},
      });

      for (const user of users) {
        await tx.user.upsert({
          where: { organizationId_email: { organizationId: savedOrganization.id, email: user.email } },
          create: { organizationId: savedOrganization.id, ...user },
          update: user,
        });
      }
    }
  });

  console.log('Seeded Alpha and Beta, their projects, and four test accounts.');
}

seed()
  .catch((error: unknown) => {
    console.error('Database seed failed:', error instanceof Error ? error.message : 'Unknown error');
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
