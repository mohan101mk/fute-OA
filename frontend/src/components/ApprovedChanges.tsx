import { useEffect, useState } from 'react';
import { api, ApiError, errorMessage, type ProjectChange } from '../api';
import ChangeEntry from './ChangeEntry';

export default function ApprovedChanges({ projectId, reload, onSessionExpired }: {
  projectId: string; reload: number; onSessionExpired: () => void;
}) {
  const [changes, setChanges] = useState<ProjectChange[] | null>(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api<{ changes: ProjectChange[] }>('/projects/' + projectId + '/approved-changes', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) { setChanges(result.changes); setError(''); } })
      .catch(error => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) onSessionExpired();
        else setError(errorMessage(error));
      });
    return () => controller.abort();
  }, [projectId, refresh, reload, onSessionExpired]);

  return (
    <section className="border border-rule bg-paper" aria-labelledby="approved-heading">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-5 sm:px-7">
        <h2 id="approved-heading" className="font-display text-3xl">Approved changes</h2>
        <button className="button-secondary" onClick={() => setRefresh(previous => previous + 1)}>Refresh</button>
      </div>
      {error && <p className="p-5 text-sm text-crimson-dark" role="alert">{error}</p>}
      {!changes && !error && <p role="status" className="p-5 text-sm text-muted">Loading approved changes…</p>}
      {changes?.length === 0 && <p className="p-5 text-sm text-muted sm:p-7">No approved changes yet.</p>}
      {changes && <ul className="divide-y divide-rule">{changes.map(change => <ChangeEntry key={change.id} change={change} />)}</ul>}
    </section>
  );
}
