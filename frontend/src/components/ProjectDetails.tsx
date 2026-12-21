import { useEffect, useState } from 'react';
import { api, ApiError, errorMessage, type DocumentVersionSummary, type PendingChangeSummary, type Project } from '../api';

type Props = {
  project: Project;
  permissions: string[];
  onBack: () => void;
  onSessionExpired: () => void;
};

type Detail = {
  project: Project;
  versions?: DocumentVersionSummary[];
  changes?: PendingChangeSummary[];
};

export default function ProjectDetails({ project, permissions, onBack, onSessionExpired }: Props) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const canViewDocuments = permissions.includes('view_documents');
  const canReview = permissions.includes('review_changes');

  useEffect(() => {
    const controller = new AbortController();
    const path = '/projects/' + project.id;
    const options = { signal: controller.signal };

    async function load() {
      try {
        const [projectResult, versionsResult, changesResult] = await Promise.all([
          api<{ project: Project }>(path, options),
          canViewDocuments ? api<{ versions: DocumentVersionSummary[] }>(path + '/versions', options) : undefined,
          canReview ? api<{ changes: PendingChangeSummary[] }>(path + '/review-queue', options) : undefined,
        ]);
        if (!controller.signal.aborted) {
          setDetail({ project: projectResult.project, versions: versionsResult?.versions, changes: changesResult?.changes });
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) onSessionExpired();
        else setError(errorMessage(error));
      }
    }

    void load();
    return () => controller.abort();
  }, [project.id, canViewDocuments, canReview, onSessionExpired]);

  return (
    <section>
      <button className="mb-5 text-sm font-medium text-teal-800 hover:underline" onClick={onBack}>← All projects</button>
      <h1 className="text-3xl font-semibold tracking-tight">{project.name}</h1>
      <p className="mt-1 text-slate-500">{project.description}</p>
      {error && <p role="alert" className="mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {!detail && !error && <p role="status" className="mt-5 text-sm text-slate-500">Loading project…</p>}
      {detail && (
        <div className="mt-7 grid gap-5 md:grid-cols-2">
          {detail.versions && (
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-semibold">Document history</h2>
              {detail.versions.length === 0 ? <p className="mt-3 text-sm text-slate-500">No documents uploaded yet.</p> : (
                <ul className="mt-3 divide-y divide-slate-100">
                  {detail.versions.map((version) => <li key={version.id} className="py-2 text-sm">V{version.versionNumber} · {version.fileName}</li>)}
                </ul>
              )}
            </section>
          )}
          {detail.changes && (
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-semibold">Pending review</h2>
              {detail.changes.length === 0 ? <p className="mt-3 text-sm text-slate-500">No changes awaiting review.</p> : (
                <ul className="mt-3 divide-y divide-slate-100">
                  {detail.changes.map((change) => <li key={change.id} className="py-2 text-sm">{change.field} · {change.oldValue} → {change.newValue}</li>)}
                </ul>
              )}
            </section>
          )}
        </div>
      )}
    </section>
  );
}
