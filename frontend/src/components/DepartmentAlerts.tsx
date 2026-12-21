import { useEffect, useState } from 'react';
import { api, ApiError, errorMessage, type DepartmentAlert } from '../api';
import ReviewPanel from './ReviewPanel';

export default function DepartmentAlerts({ projectId, canReview = false, onOpenProject, onSessionExpired }: {
  projectId?: string;
  canReview?: boolean;
  onOpenProject?: (id: string) => void;
  onSessionExpired: () => void;
}) {
  const [alerts, setAlerts] = useState<DepartmentAlert[] | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const path = projectId ? '/projects/' + projectId + '/alerts' : '/projects/alerts';
    api<{ alerts: DepartmentAlert[] }>(path, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) { setAlerts(result.alerts); setError(''); } })
      .catch(error => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) onSessionExpired();
        else setError(errorMessage(error));
      });
    return () => controller.abort();
  }, [projectId, reload, onSessionExpired]);

  return (
    <section className="border border-rule bg-paper" aria-labelledby="alerts-heading">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-5 sm:px-7">
        <h2 id="alerts-heading" className="font-display text-3xl">Department alerts</h2>
        <button className="button-secondary" onClick={() => setReload(previous => previous + 1)}>Refresh</button>
      </div>
      {canReview && <div className="border-b border-rule"><ReviewPanel refreshToken={reload} onSessionExpired={onSessionExpired} onDecided={() => setReload(previous => previous + 1)} /></div>}
      {error && <p role="alert" className="p-5 text-sm text-crimson-dark">{error}</p>}
      {!alerts && !error && <p role="status" className="p-5 text-sm text-muted">Loading alerts…</p>}
      {alerts?.length === 0 && <p className="p-5 text-sm text-muted sm:p-7">No approved-change alerts for your department yet.</p>}
      {alerts && <ul className="divide-y divide-rule">{alerts.map(alert => {
        const project = alert.change.comparison.project;
        return <li key={alert.id} className="px-5 py-5 sm:px-7">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-semibold">{alert.change.field}</h3>
            <time className="text-xs text-muted" dateTime={alert.createdAt}>{new Date(alert.createdAt).toLocaleString()}</time>
          </div>
          <p className="mt-1 text-sm">{alert.message}</p>
          <p className="mt-2 text-sm text-muted">{alert.change.suggestedAction}</p>
          {onOpenProject && <button className="mt-3 text-sm font-semibold text-crimson hover:underline" onClick={() => onOpenProject(project.id)}>{project.name} · View approved changes</button>}
        </li>;
      })}</ul>}
    </section>
  );
}
