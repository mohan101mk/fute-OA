import { useEffect, useState } from 'react';

type Health = 'checking' | 'connected' | 'unavailable';

export default function App() {
  const [health, setHealth] = useState<Health>('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function checkHealth() {
      try {
        const response = await fetch('/api/health', { signal: controller.signal });
        if (!response.ok) throw new Error('API unavailable');

        const data = await response.json();
        if (data.status !== 'ok') throw new Error('Unexpected health response');

        if (!controller.signal.aborted) setHealth('connected');
      } catch {
        if (!controller.signal.aborted) setHealth('unavailable');
      }
    }

    void checkHealth();
    return () => controller.abort();
  }, [attempt]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6 text-slate-900">
      <section className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold tracking-tight">Project Change Desk</h1>
        <div className="mt-6 border-t border-slate-200 pt-5">
          <h2 className="text-sm font-medium text-slate-600">API connection</h2>
          <p className="mt-2 flex items-center gap-2 font-medium" role="status">
            <span
              aria-hidden="true"
              className={`size-2.5 rounded-full ${health === 'connected' ? 'bg-emerald-500' : health === 'unavailable' ? 'bg-red-500' : 'bg-amber-400'}`}
            />
            {health === 'connected' && 'Connected'}
            {health === 'checking' && 'Checking connection…'}
            {health === 'unavailable' && 'Backend unavailable'}
          </p>
          {health === 'unavailable' && (
            <button
              type="button"
              className="mt-4 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2"
              onClick={() => {
                setHealth('checking');
                setAttempt((previous) => previous + 1);
              }}
            >
              Retry connection
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
