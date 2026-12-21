import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type Session } from './api';
import LoginPage from './components/LoginPage';
import Workspace from './components/Workspace';

type AuthState = { status: 'loading' | 'anonymous' | 'unavailable' } | { status: 'authenticated'; session: Session };

export default function App() {
  const [auth, setAuth] = useState<AuthState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api<Session>('/auth/me', { signal: controller.signal })
      .then((session) => { if (!controller.signal.aborted) setAuth({ status: 'authenticated', session }); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setAuth({ status: error instanceof ApiError && error.status === 401 ? 'anonymous' : 'unavailable' });
      });
    return () => controller.abort();
  }, [attempt]);

  const signOut = useCallback(() => setAuth({ status: 'anonymous' }), []);

  if (auth.status === 'authenticated') return <Workspace session={auth.session} onSignOut={signOut} />;
  if (auth.status === 'anonymous') return <LoginPage onSignIn={(session) => setAuth({ status: 'authenticated', session })} />;

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-5">
      <section className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-7 text-center">
        <h1 className="text-xl font-semibold">Project Change Desk</h1>
        <p role="status" className="mt-3 text-sm text-slate-500">{auth.status === 'loading' ? 'Checking your session…' : 'Unable to connect to the application.'}</p>
        {auth.status === 'unavailable' && <button onClick={() => { setAuth({ status: 'loading' }); setAttempt((previous) => previous + 1); }} className="mt-4 rounded-lg bg-teal-800 px-4 py-2 text-sm font-medium text-white">Retry</button>}
      </section>
    </main>
  );
}
