import { useEffect, useState } from 'react';
import { api, ApiError, errorMessage, type DocumentVersionSummary, type Project } from '../api';
import DocumentHistory from './DocumentHistory';
import ComparisonPanel from './ComparisonPanel';
import ReviewPanel from './ReviewPanel';
import ApprovedChanges from './ApprovedChanges';
import DepartmentAlerts from './DepartmentAlerts';

type Props = {
  project: Project;
  permissions: string[];
  onBack: () => void;
  onSessionExpired: () => void;
};

type Detail = { project: Project };

export default function ProjectDetails({ project, permissions, onBack, onSessionExpired }: Props) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [reload, setReload] = useState(0);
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
        const result = await api<{ project: Project }>(path, options);
        if (!controller.signal.aborted) setDetail(result);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) onSessionExpired();
        else setError(errorMessage(error));
      }
    }

    void load();
    return () => controller.abort();
  }, [project.id, onSessionExpired]);

  return (
    <section>
      <button className="mb-5 text-sm font-medium text-crimson hover:underline" onClick={onBack}>All projects</button>
      <h1 className="font-display text-5xl leading-tight">{project.name}</h1>
      <p className="mt-1 text-muted">{project.description}</p>
      {error && <p role="alert" className="mt-5 rounded-md bg-rosewash p-4 text-sm text-crimson-dark">{error}</p>}
      {!detail && !error && <p role="status" className="mt-5 text-sm text-muted">Loading project…</p>}
      {detail && (
        <div className="mt-7 space-y-6">
          {canReview && <ReviewPanel projectId={project.id} onSessionExpired={onSessionExpired} onDecided={() => setReload(previous => previous + 1)} />}
          {permissions.includes('view_alerts') && <DepartmentAlerts key={reload} projectId={project.id} onSessionExpired={onSessionExpired} />}
          {canViewDocuments && <DocumentHistory projectId={project.id} canUpload={canUpload} versions={versions} setVersions={setVersions} onSessionExpired={onSessionExpired} />}
          {canViewComparisons && (canReview ? <details className="border border-rule bg-paper">
            <summary className="cursor-pointer px-5 py-5 font-display text-3xl sm:px-7">Comparison history</summary>
            <ComparisonPanel key={reload} projectId={project.id} versions={versions} canCompare={false} onSessionExpired={onSessionExpired} />
          </details> : <ComparisonPanel projectId={project.id} versions={versions} canCompare={canCompare} onSessionExpired={onSessionExpired} />)}
          {permissions.includes('view_approved_changes') && <ApprovedChanges projectId={project.id} reload={reload} onSessionExpired={onSessionExpired} />}
        </div>
      )}
    </section>
  );
}
