import { useEffect, useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { api, ApiError, errorMessage, type DocumentVersion, type DocumentVersionSummary } from '../api';

type Props = {
  projectId: string;
  canUpload: boolean;
  versions: DocumentVersionSummary[] | null;
  setVersions: Dispatch<SetStateAction<DocumentVersionSummary[] | null>>;
  onSessionExpired: () => void;
};
const MAX_BYTES = 5 * 1024 * 1024;
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export default function DocumentHistory({ projectId, canUpload, versions, setVersions, onSessionExpired }: Props) {
  const path = '/projects/' + projectId + '/versions';
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loadingVersion, setLoadingVersion] = useState<string | null>(null);
  const [selected, setSelected] = useState<DocumentVersion | null>(null);
  const [reload, setReload] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<{ versions: DocumentVersionSummary[] }>(path, { signal: controller.signal })
      .then(({ versions }) => {
        if (!controller.signal.aborted) setVersions(versions);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) onSessionExpired();
        else setError(errorMessage(error));
      });
    return () => controller.abort();
  }, [path, reload, setVersions, onSessionExpired]);

  function handleError(error: unknown) {
    if (error instanceof ApiError && error.status === 401) onSessionExpired();
    else setError(errorMessage(error));
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || uploading) return;
    setError('');
    setNotice('');
    if (!/\.(txt|pdf)$/i.test(file.name)) {
      setError('Choose a TXT or text-based PDF file.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('The file exceeds the 5 MB upload limit.');
      return;
    }

    setUploading(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const { version } = await api<{ version: DocumentVersionSummary }>(path, { method: 'POST', body });
      setVersions(previous => [version, ...(previous ?? [])]);
      setFile(null);
      if (input.current) input.current.value = '';
      setNotice('Version ' + version.versionNumber + ' uploaded successfully.');
      setReload(previous => previous + 1);
    } catch (error) {
      handleError(error);
    } finally {
      setUploading(false);
    }
  }

  async function viewVersion(versionId: string) {
    setError('');
    setLoadingVersion(versionId);
    try {
      const { version } = await api<{ version: DocumentVersion }>(path + '/' + versionId);
      setSelected(version);
    } catch (error) {
      handleError(error);
    } finally {
      setLoadingVersion(null);
    }
  }

  return (
    <section aria-labelledby="history-heading" className="border border-rule bg-paper">
      <div className="border-b border-rule px-5 py-5 sm:px-7">
        <h2 id="history-heading" className="font-display text-3xl leading-none">Document history</h2>
        <p className="mt-2 text-sm text-muted">Original project briefs and their revisions.</p>
      </div>

      {canUpload && (
        <form onSubmit={upload} className="border-b border-rule bg-ivory px-5 py-5 sm:px-7">
          <label htmlFor="document-upload" className="block text-sm font-semibold">Upload a new version</label>
          <p id="upload-hint" className="mt-1 text-xs text-muted">TXT or text-based PDF · Up to 5 MB</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <input ref={input} id="document-upload" type="file" accept=".txt,.pdf,text/plain,application/pdf"
              aria-describedby="upload-hint" disabled={uploading}
              className="min-w-0 flex-1 rounded-md border border-rule bg-paper text-sm text-muted file:mr-3 file:border-0 file:border-r file:border-rule file:bg-paper file:px-3 file:py-2.5 file:text-sm file:font-medium file:text-crimson hover:file:bg-rosewash disabled:opacity-55"
              onChange={event => { setFile(event.target.files?.[0] ?? null); setError(''); setNotice(''); }} />
            <button className="button-primary w-full sm:w-auto" type="submit" disabled={!file || uploading}>{uploading ? 'Uploading…' : 'Upload version'}</button>
          </div>
        </form>
      )}

      {error && <p role="alert" className="mx-5 mt-4 rounded-md bg-rosewash p-3 text-sm text-crimson-dark sm:mx-7">{error}</p>}
      {notice && <p role="status" className="mx-5 mt-4 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800 sm:mx-7">{notice}</p>}
      {!versions && !error && <p role="status" className="px-5 py-7 text-sm text-muted sm:px-7">Loading document versions…</p>}
      {!versions && error && <button className="button-secondary m-5 sm:m-7" onClick={() => { setError(''); setReload(previous => previous + 1); }}>Retry</button>}
      {versions?.length === 0 && (
        <div className="px-5 py-10 text-center sm:px-7">
          <p className="font-semibold">No documents yet</p>
          <p className="mt-2 text-sm text-muted">{canUpload ? 'Upload the first project brief to start the version history.' : 'Document versions will appear when a designer uploads them.'}</p>
        </div>
      )}
      {versions && versions.length > 0 && (
        <ul className="divide-y divide-rule">
          {versions.map((version, index) => (
            <li key={version.id} className="grid items-center gap-4 px-5 py-4 sm:grid-cols-[4.5rem_minmax(0,1fr)_auto] sm:px-7">
              <div className="flex items-baseline gap-2 sm:block">
                <p className="font-display text-3xl leading-none tabular-nums">V{version.versionNumber}</p>
                {index === 0 && <span className="text-xs font-medium text-crimson">Latest</span>}
              </div>
              <div className="min-w-0">
                <p className="break-all text-sm font-semibold">{version.fileName}</p>
                <p className="mt-1 text-xs text-muted">{version.mimeType === 'application/pdf' ? 'PDF' : 'TXT'} · {version.uploadedBy.name} · {dateFormat.format(new Date(version.createdAt))}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="button-secondary" disabled={loadingVersion !== null} onClick={() => { void viewVersion(version.id); }}>
                  {loadingVersion === version.id ? 'Loading…' : 'View text'}
                </button>
                <a className="button-secondary" href={'/api' + path + '/' + version.id + '/download'} download={version.fileName}>Download</a>
              </div>
            </li>
          ))}
        </ul>
      )}

      {selected && (
        <div className="border-t border-rule px-5 py-5 sm:px-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-2xl">Version {selected.versionNumber}</h3>
              <p className="mt-1 break-all text-sm text-muted">{selected.fileName} · Extracted text</p>
            </div>
            <button className="button-secondary" onClick={() => setSelected(null)}>Close text</button>
          </div>
          <pre className="mt-4 max-h-96 overflow-auto whitespace-pre-wrap break-words border border-rule bg-ivory p-4 font-sans text-sm leading-relaxed">{selected.extractedText}</pre>
        </div>
      )}
    </section>
  );
}
