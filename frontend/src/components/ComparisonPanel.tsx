import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, errorMessage, postJson, type Comparison, type ComparisonChange, type DocumentVersionSummary } from '../api';

type Props = {
  projectId: string;
  versions: DocumentVersionSummary[] | null;
  canCompare: boolean;
  onSessionExpired: () => void;
};

const statusLabel = {
  PENDING: 'Waiting to compare',
  PROCESSING: 'Comparing',
  COMPLETED: 'Comparison complete',
  FAILED: 'Comparison failed',
} as const;

function changeStatus(status: string) {
  if (status === 'PENDING') return 'Pending review';
  if (status === 'APPROVED') return 'Approved';
  return 'Rejected';
}

function ChangeEntry({ change }: { change: ComparisonChange }) {
  return (
    <li className="px-5 py-6 sm:px-7">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-3xl">{change.field}</h3>
        <span className="text-xs font-semibold text-crimson">{changeStatus(change.status)}</span>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="border border-rule bg-ivory p-4">
          <p className="text-xs font-medium text-muted">Original value</p>
          <p className="mt-1 break-words text-lg font-semibold">{change.oldValue}</p>
          <blockquote className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">{change.oldEvidence}</blockquote>
        </div>
        <div className="border border-rule bg-paper p-4">
          <p className="text-xs font-medium text-muted">Revised value</p>
          <p className="mt-1 break-words text-lg font-semibold">{change.newValue}</p>
          <blockquote className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">{change.newEvidence}</blockquote>
        </div>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_2fr]">
        <div>
          <p className="text-xs font-semibold text-muted">Affected departments</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {change.affectedDepartments.map(department => (
              <span key={department} className="rounded-sm border border-rule px-2 py-1 text-xs font-medium capitalize">{department.toLowerCase()}</span>
            ))}
          </div>
        </div>
        <div>
          <p className="text-xs font-semibold text-muted">Suggested action</p>
          <p className="mt-1 text-sm leading-relaxed">{change.suggestedAction}</p>
        </div>
      </div>
      {change.impactInferred && <p className="mt-4 rounded-sm bg-ivory px-3 py-2.5 text-sm text-muted"><strong className="text-ink">Inferred impact</strong> · {change.impactNote ?? 'Requires reviewer confirmation.'}</p>}
      {!change.impactInferred && change.impactNote && <p className="mt-3 text-sm text-muted">{change.impactNote}</p>}
    </li>
  );
}

export default function ComparisonPanel({ projectId, versions, canCompare, onSessionExpired }: Props) {
  const path = '/projects/' + projectId + '/comparisons';
  const [comparisons, setComparisons] = useState<Comparison[] | null>(null);
  const [oldChoice, setOldChoice] = useState('');
  const [newChoice, setNewChoice] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  const oldVersionId = oldChoice || versions?.[1]?.id || '';
  const newVersionId = newChoice || versions?.[0]?.id || '';
  const original = versions?.find(version => version.id === oldVersionId);
  const revised = versions?.find(version => version.id === newVersionId);
  const validPair = Boolean(original && revised && original.versionNumber < revised.versionNumber);
  const selected = comparisons?.find(comparison => comparison.id === selectedId) ?? comparisons?.[0];
  const hasProcessing = comparisons?.some(comparison => comparison.status === 'PROCESSING' && !comparison.retryAvailable) ?? false;

  useEffect(() => {
    const controller = new AbortController();
    api<{ comparisons: Comparison[] }>(path, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setComparisons(result.comparisons); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) onSessionExpired();
        else setError(errorMessage(error));
      });
    return () => controller.abort();
  }, [path, reload, onSessionExpired]);

  useEffect(() => {
    if (!hasProcessing) return;
    const timer = window.setInterval(() => setReload(previous => previous + 1), 2500);
    return () => window.clearInterval(timer);
  }, [hasProcessing]);

  async function execute(retryId?: string) {
    setBusy(true);
    setError('');
    try {
      const result = retryId
        ? await postJson<{ comparison: Comparison }>(path + '/' + retryId + '/retry', {})
        : await postJson<{ comparison: Comparison }>(path, { oldVersionId, newVersionId });

      const comparison = result.comparison;
      setComparisons(previous => [comparison, ...(previous ?? []).filter(item => item.id !== comparison.id)]);
      setSelectedId(comparison.id);
      setReload(previous => previous + 1);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onSessionExpired();
      else setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function compare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (validPair && !busy) void execute();
  }

  return (
    <section className="border border-rule bg-paper" aria-labelledby="comparison-heading">
      <div className="border-b border-rule px-5 py-5 sm:px-7">
        <h2 id="comparison-heading" className="font-display text-3xl leading-none">AI comparison</h2>
        <p className="mt-2 text-sm text-muted">Compare two briefs and inspect the source evidence before review.</p>
      </div>

      {canCompare && (
        <form className="border-b border-rule bg-ivory px-5 py-5 sm:px-7" onSubmit={compare}>
          {(versions?.length ?? 0) < 2 ? (
            <p className="text-sm text-muted">Upload at least two document versions to compare.</p>
          ) : (
            <div className="grid items-end gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              <div className="min-w-0">
                <label htmlFor="original-version" className="mb-1.5 block text-sm font-semibold">Original version</label>
                <select id="original-version" className="field-input" value={oldVersionId} disabled={busy} onChange={event => setOldChoice(event.target.value)}>
                  {versions?.map(version => <option key={version.id} value={version.id}>V{version.versionNumber} · {version.fileName}</option>)}
                </select>
              </div>
              <div className="min-w-0">
                <label htmlFor="revised-version" className="mb-1.5 block text-sm font-semibold">Revised version</label>
                <select id="revised-version" className="field-input" value={newVersionId} disabled={busy} onChange={event => setNewChoice(event.target.value)}>
                  {versions?.map(version => <option key={version.id} value={version.id}>V{version.versionNumber} · {version.fileName}</option>)}
                </select>
              </div>
              <button type="submit" className="button-primary" disabled={!validPair || busy}>{busy ? 'Comparing…' : 'Compare versions'}</button>
              {!validPair && <p className="text-sm text-crimson lg:col-span-3">Choose an original version older than the revised version.</p>}
            </div>
          )}
        </form>
      )}

      {error && <div role="alert" className="mx-5 mt-4 rounded-md bg-rosewash p-3 text-sm text-crimson-dark sm:mx-7">{error}</div>}
      {busy && <p role="status" className="mx-5 mt-4 bg-ivory p-3 text-sm text-muted sm:mx-7">Comparing source documents. This may take up to 45 seconds.</p>}
      {!comparisons && !error && <p role="status" className="px-5 py-5 text-sm text-muted sm:px-7">Loading comparisons…</p>}
      {!comparisons && error && <button className="button-secondary m-5" onClick={() => { setError(''); setReload(previous => previous + 1); }}>Retry loading</button>}
      {comparisons?.length === 0 && !busy && (
        <div className="px-5 py-7 sm:px-7">
          <p className="font-semibold">No comparisons yet</p>
          <p className="mt-1 text-sm text-muted">{canCompare ? 'Select two revisions to detect changes.' : 'Comparisons will appear when a designer submits them.'}</p>
        </div>
      )}

      {selected && (
        <>
          <div className="border-b border-rule px-5 py-5 sm:px-7">
            {comparisons && comparisons.length > 1 && (
              <div className="mb-5 max-w-lg">
                <label htmlFor="comparison-history" className="mb-1.5 block text-sm font-semibold">Comparison history</label>
                <select id="comparison-history" className="field-input" value={selected.id} onChange={event => setSelectedId(event.target.value)}>
                  {comparisons.map(comparison => <option key={comparison.id} value={comparison.id}>V{comparison.oldVersion.versionNumber} to V{comparison.newVersion.versionNumber} · {statusLabel[comparison.status]}</option>)}
                </select>
              </div>
            )}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-3xl">Version {selected.oldVersion.versionNumber} to {selected.newVersion.versionNumber}</h3>
                {selected.provider && selected.model && <p className="mt-1 break-all text-xs text-muted">{selected.provider === 'GROQ' ? 'Groq' : 'OpenAI'} · {selected.model}</p>}
                {selected.inputTokens !== null && selected.outputTokens !== null && <p className="mt-1 text-xs text-muted">{selected.inputTokens.toLocaleString()} input tokens · {selected.outputTokens.toLocaleString()} output tokens</p>}
              </div>
              <p className="text-sm font-semibold text-crimson">{selected.status === 'COMPLETED' ? selected.changes.length + (selected.changes.length === 1 ? ' change detected' : ' changes detected') : statusLabel[selected.status]}</p>
            </div>
            {selected.errorMessage && <p role="alert" className="mt-4 rounded-md bg-rosewash p-3 text-sm text-crimson-dark">{selected.errorMessage}</p>}
            {selected.status === 'PROCESSING' && !selected.retryAvailable && <p role="status" className="mt-3 text-sm text-muted">The comparison is still processing. Results will appear here automatically.</p>}
            {canCompare && selected.retryAvailable && <button className="button-primary mt-4" disabled={busy} onClick={() => { void execute(selected.id); }}>{busy ? 'Comparing…' : 'Retry comparison'}</button>}
          </div>
          {selected.status === 'COMPLETED' && (
            selected.changes.length === 0 ? <p className="px-5 py-7 text-sm text-muted sm:px-7">No meaningful changes detected between these versions.</p> : (
              <ul className="divide-y divide-rule">{selected.changes.map(change => <ChangeEntry key={change.id} change={change} />)}</ul>
            )
          )}
        </>
      )}
    </section>
  );
}
