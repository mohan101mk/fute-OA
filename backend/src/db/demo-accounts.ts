import { Department, Role } from '@prisma/client';

export const demoOrganizations = [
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
        name: 'Beta Designer',
        email: 'designer@beta.example',
        role: Role.DESIGNER,
        department: Department.DESIGN,
        passwordKey: 'SEED_BETA_DESIGNER_PASSWORD',
      },
      {
        name: 'Beta Reviewer',
        email: 'reviewer@beta.example',
        role: Role.REVIEWER,
        department: Department.REVIEW,
        passwordKey: 'SEED_BETA_REVIEWER_PASSWORD',
      },
      {
        name: 'Beta Marketing',
        email: 'marketing@beta.example',
        role: Role.MARKETING,
        department: Department.MARKETING,
        passwordKey: 'SEED_BETA_MARKETING_PASSWORD',
      },
    ],
  },
];

export function publicDemoAccounts() {
  if (process.env.DEMO_CREDENTIALS_ENABLED !== 'true') return [];
  return demoOrganizations.flatMap(organization => organization.users.flatMap(user => {
    const password = process.env[user.passwordKey];
    if (!password) return [];
    return [{ organization: organization.slug, name: user.name, email: user.email, role: user.role, password }];
  }));
}
