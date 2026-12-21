import { useState, type FormEvent } from 'react';
import { errorMessage, postJson, type Session } from '../api';

const inputClass = 'w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15';

export default function LoginPage({ onSignIn }: { onSignIn: (session: Session) => void }) {
  const [organization, setOrganization] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError('');

    try {
      const session = await postJson<Session>('/auth/login', { organization, email, password });
      onSignIn(session);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-5 text-slate-900">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-9" aria-labelledby="sign-in-heading">
        <div className="mb-8 flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-lg bg-teal-800 text-sm font-bold text-white" aria-hidden="true">PC</div>
          <p className="font-semibold tracking-tight">Project Change Desk</p>
        </div>
        <h1 id="sign-in-heading" className="text-3xl font-semibold tracking-tight">Sign in</h1>
        <p className="mt-2 text-sm text-slate-500">Access your organisation's project workspace.</p>

        <form className="mt-7 space-y-5" onSubmit={signIn}>
          <div>
            <label htmlFor="organization" className="mb-1.5 block text-sm font-medium">Organisation</label>
            <input id="organization" name="organization" autoComplete="organization" required value={organization}
              onChange={(event) => setOrganization(event.target.value)} placeholder="e.g. alpha" maxLength={63} className={inputClass} />
          </div>
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium">Email address</label>
            <input id="email" name="email" type="email" autoComplete="username" required value={email}
              onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" maxLength={254} className={inputClass} />
          </div>
          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium">Password</label>
            <input id="password" name="password" type="password" autoComplete="current-password" required value={password}
              onChange={(event) => setPassword(event.target.value)} maxLength={72} className={inputClass} />
          </div>
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <button type="submit" disabled={submitting}
            className="w-full rounded-lg bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800 disabled:opacity-60">
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </section>
    </main>
  );
}
