import { useEffect, useState } from 'react';
import { api, ApiError, errorMessage, type DocumentVersionSummary, type PendingChangeSummary, type Project } from '../api';
import DocumentHistory from './DocumentHistory';
import ComparisonPanel from './ComparisonPanel';

type Props = {
  project: Project;
  permissions: string[];
  onBack: () => void;
  onSessionExpired: () => void;
};

type Detail = { project: Project; changes?: PendingChangeSummary[] };

export default function ProjectDetails({ project, permissions, onBack, onSessionExpired }: Props) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [versions, setVersions] = useState<DocumentVersionSummary[] | null>(null);
  const canViewDocuments = permissions.includes('view_documents');
  const canUpload = permissions.includes('upload_documents');
  const canReview = permissions.includes('review_changes');
  const canCompare = permissions.includes('run_comparison');
  const canViewComparisons = permissions.includes('view_pending_changes');

  useEffect(() => {
    const controller = new AbortController();
    const path = '/projects/' + project.id;
    const options = { signal: controller.signal };

    async function load() {
      try {
        const [projectResult, changesResult] = await Promise.all([
          api<{ project: Project }>(path, options),
          canReview ? api<{ changes: PendingChangeSummary[] }>(path + '/review-queue', options) : undefined,
        ]);
        if (!controller.signal.aborted) {
          setDetail({ project: projectResult.project, changes: changesResult?.changes });
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) onSessionExpired();
        else setError(errorMessage(error));
      }
    }

    void load();
    return () => controller.abort();
  }, [project.id, canReview, onSessionExpired]);

  return (
    <section>
      <button className="mb-5 text-sm font-medium text-crimson hover:underline" onClick={onBack}>All projects</button>
      <h1 className="font-display text-5xl leading-tight">{project.name}</h1>
      <p className="mt-1 text-muted">{project.description}</p>
      {error && <p role="alert" className="mt-5 rounded-md bg-rosewash p-4 text-sm text-crimson-dark">{error}</p>}
      {!detail && !error && <p role="status" className="mt-5 text-sm text-muted">Loading project…</p>}
      {detail && (
        <div className="mt-7 space-y-6">
          {canViewDocuments && <DocumentHistory projectId={project.id} canUpload={canUpload} versions={versions} setVersions={setVersions} onSessionExpired={onSessionExpired} />}
          {canViewComparisons && <ComparisonPanel projectId={project.id} versions={versions} canCompare={canCompare} onSessionExpired={onSessionExpired} />}
          {detail.changes && (
            <section className="border border-rule bg-paper p-5 sm:p-7">
              <h2 className="font-display text-3xl">Pending review</h2>
              {detail.changes.length === 0 ? <p className="mt-3 text-sm text-muted">No changes awaiting review.</p> : (
                <ul className="mt-3 divide-y divide-rule">
                  {detail.changes.map((change) => <li key={change.id} className="py-2 text-sm">{change.field} · {change.oldValue} to {change.newValue}</li>)}
                </ul>
              )}
            </section>
          )}
        </div>
      )}
    </section>
  );
}
