import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, errorMessage, postJson, type ProjectChange, type ReviewDecision } from '../api';
import ChangeEntry from './ChangeEntry';

type Queue = { changes: ProjectChange[]; history: ProjectChange[] };

function DecisionForm({ change, projectId, onDecided, onSessionExpired }: {
  change: ProjectChange;
  projectId: string;
  onDecided: (change?: ProjectChange) => void;
  onSessionExpired: () => void;
}) {
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [finalized, setFinalized] = useState(false);
  const [error, setError] = useState('');
  const [outcome, setOutcome] = useState<ReviewDecision['decision']>('APPROVED');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || finalized || !comment.trim()) return;
    setBusy(true);
    setError('');
    try {
      const result = await postJson<{ change: ProjectChange }>('/projects/' + projectId + '/changes/' + change.id + '/decision', { decision: outcome, comment });
      setFinalized(true);
      onDecided(result.change);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onSessionExpired();
      else if (error instanceof ApiError && error.status === 409) {
        setFinalized(true);
        setError(errorMessage(error));
        onDecided();
      }
      else setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="mt-5 border-t border-rule pt-5" onSubmit={submit}>
      <label className="mb-2 block text-sm font-semibold" htmlFor={'comment-' + change.id}>Review comment</label>
      <textarea id={'comment-' + change.id} value={comment} onChange={event => setComment(event.target.value)} className="field-input min-h-20 resize-y" placeholder="Record your reason for the decision." required maxLength={2000} disabled={busy || finalized} />
      <fieldset className="mt-3" disabled={busy || finalized}>
        <legend className="mb-2 text-sm font-semibold">Decision</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="radio" className="accent-crimson" checked={outcome === 'APPROVED'} onChange={() => setOutcome('APPROVED')} name={'decision-' + change.id} /> Approve</label>
          <label className="flex items-center gap-2"><input type="radio" className="accent-crimson" checked={outcome === 'REJECTED'} onChange={() => setOutcome('REJECTED')} name={'decision-' + change.id} /> Reject</label>
        </div>
      </fieldset>
      {error && <p role="alert" className="mt-3 text-sm text-crimson-dark">{error}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="submit" className={outcome === 'APPROVED' ? 'button-primary' : 'button-secondary'} disabled={busy || finalized || !comment.trim()}>{busy ? 'Recording…' : outcome === 'APPROVED' ? 'Approve change' : 'Reject change'}</button>
        <p className="text-xs text-muted">This decision is final.</p>
      </div>
    </form>
  );
}

export default function ReviewPanel({ projectId, onSessionExpired, onDecided, refreshToken = 0 }: {
  projectId?: string;
  refreshToken?: number;
  onSessionExpired: () => void;
  onDecided: () => void;
}) {
  const [queue, setQueue] = useState<Queue | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api<Queue>(projectId ? '/projects/' + projectId + '/review-queue' : '/projects/review-queue', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) { setQueue(result); setError(''); } })
      .catch(error => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) onSessionExpired();
        else setError(errorMessage(error));
      });
    return () => controller.abort();
  }, [projectId, reload, refreshToken, onSessionExpired]);

  function refresh(change?: ProjectChange) {
    if (change) {
      setQueue(previous => previous && {
        changes: previous.changes.filter(item => item.id !== change.id),
        history: [change, ...previous.history.filter(item => item.id !== change.id)],
      });
    }
    setReload(previous => previous + 1);
    onDecided();
  }

  return (
    <section className={projectId ? 'border border-rule bg-paper' : 'bg-paper'} aria-labelledby="review-heading">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-rule px-5 py-4 sm:px-7">
        <div>
          <h2 id="review-heading" className={projectId ? 'font-display text-3xl' : 'text-base font-semibold'}>Pending review</h2>
          {queue && <p className="mt-1 text-sm text-muted" aria-live="polite">{queue.changes.length} awaiting decision</p>}
        </div>
        {projectId && <button className="button-secondary" onClick={() => refresh()}>Refresh</button>}
      </div>
      {error && <p role="alert" className="m-5 text-sm text-crimson-dark">{error}</p>}
      {!queue && !error && <p role="status" className="p-5 text-sm text-muted">Loading review queue…</p>}
      {queue?.changes.length === 0 && <p className="p-5 text-sm text-muted sm:p-7">No changes awaiting review.</p>}
      {queue && <ul className="divide-y divide-rule">{queue.changes.map(change => (
        projectId ? <ChangeEntry key={change.id} change={change}>
          <DecisionForm change={change} projectId={projectId} onDecided={refresh} onSessionExpired={onSessionExpired} />
        </ChangeEntry> : <li key={change.id}>
          <details>
            <summary className="cursor-pointer px-5 py-4 hover:bg-ivory sm:px-7">
              <span className="inline-flex w-[calc(100%-1rem)] flex-wrap items-baseline justify-between gap-x-3 gap-y-1 align-middle">
                <span className="min-w-0">
                  <span className="block text-xs text-muted">{change.comparison.project.name} · V{change.comparison.oldVersion.versionNumber} to V{change.comparison.newVersion.versionNumber}</span>
                  <span className="mt-1 block font-semibold">{change.field}</span>
                  <span className="mt-1 block break-words text-sm text-muted">{change.oldValue} → {change.newValue}</span>
                </span>
                <span className="status-label status-pending">Review change</span>
              </span>
            </summary>
            <ul className="border-t border-rule">
              <ChangeEntry change={change}>
                <DecisionForm change={change} projectId={change.comparison.project.id} onDecided={refresh} onSessionExpired={onSessionExpired} />
              </ChangeEntry>
            </ul>
          </details>
        </li>
      ))}</ul>}
      {projectId && queue && <details className="border-t border-rule">
        <summary className="cursor-pointer px-5 py-5 font-display text-3xl sm:px-7">Decision history <span className="ml-2 font-sans text-sm text-muted">({queue.history.length})</span></summary>
        {queue.history.length === 0 ? <p className="px-5 pb-5 text-sm text-muted sm:px-7">No decisions recorded.</p> :
          <ul className="divide-y divide-rule border-t border-rule">{queue.history.map(change => <ChangeEntry key={change.id} change={change} />)}</ul>}
      </details>}
    </section>
  );
}
