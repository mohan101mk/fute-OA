export type Role = 'DESIGNER' | 'REVIEWER' | 'MARKETING' | 'SALES';

export type DemoAccount = {
  name: string;
  organization: string;
  email: string;
  role: Role;
  password: string;
};

export type Session = {
  user: {
    id: string;
    name: string;
    email: string;
    role: Role;
    department: string;
    organizationId: string;
    organization: { id: string; name: string; slug: string };
  };
  permissions: string[];
};

export type Project = {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
};

export type DocumentVersionSummary = {
  id: string;
  versionNumber: number;
  fileName: string;
  mimeType: 'text/plain' | 'application/pdf';
  createdAt: string;
  uploadedBy: { name: string };
};

export type DocumentVersion = DocumentVersionSummary & { extractedText: string };

export type PendingChangeSummary = {
  id: string;
  field: string;
  oldValue: string;
  newValue: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
};

export type ReviewDecision = {
  id: string;
  decision: 'APPROVED' | 'REJECTED';
  comment: string;
  createdAt: string;
  reviewer: { name: string };
};

export type ComparisonChange = PendingChangeSummary & {
  oldEvidence: string;
  newEvidence: string;
  affectedDepartments: string[];
  suggestedAction: string;
  impactInferred: boolean;
  impactNote: string | null;
  reviewDecisions: ReviewDecision[];
};

export type ProjectChange = ComparisonChange & {
  comparison: { project: Pick<Project, 'id' | 'name'>; oldVersion: { versionNumber: number }; newVersion: { versionNumber: number } };
};

export type DepartmentAlert = {
  id: string;
  department: string;
  message: string;
  createdAt: string;
  change: { id: string; field: string; suggestedAction: string; comparison: { project: Pick<Project, 'id' | 'name'> } };
};

export type Comparison = {
  id: string;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  provider: 'GROQ' | 'OPENAI' | null;
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  retryAvailable: boolean;
  oldVersion: Pick<DocumentVersionSummary, 'id' | 'versionNumber' | 'fileName'>;
  newVersion: Pick<DocumentVersionSummary, 'id' | 'versionNumber' | 'fileName'>;
  changes: ComparisonChange[];
};

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch('/api' + path, { ...options, credentials: 'same-origin' });
  if (response.status === 204) return undefined as T;

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, data?.error ?? 'Unable to connect to Project Change Desk.');
  }
  return data as T;
}

export function postJson<T>(path: string, body: unknown) {
  return api<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : 'Unable to connect. Please try again.';
}
