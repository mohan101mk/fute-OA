import 'dotenv/config';
import { hash } from 'bcryptjs';
import { prisma } from './client.js';
import { demoOrganizations } from './demo-accounts.js';

async function seed() {
  const configuredOrganizations = await Promise.all(demoOrganizations.map(async (organization) => {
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

  console.log('Seeded Alpha and Beta, their projects, and six demo accounts.');
}

seed()
  .catch((error: unknown) => {
    console.error('Database seed failed:', error instanceof Error ? error.message : 'Unknown error');
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
