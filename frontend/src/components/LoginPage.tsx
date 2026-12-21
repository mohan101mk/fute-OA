import { useState, type FormEvent } from 'react';
import { errorMessage, postJson, type Session } from '../api';

const inputClass = 'field-input';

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
    <main className="flex min-h-screen items-center justify-center bg-ivory px-5 py-8 text-ink">
      <section className="w-full max-w-md border border-rule bg-paper p-7 sm:p-10" aria-labelledby="sign-in-heading">
        <div className="mb-9 border-b border-rule pb-5">
          <p className="text-sm font-semibold tracking-tight text-crimson">Project Change Desk</p>
        </div>
        <h1 id="sign-in-heading" className="font-display text-5xl leading-none">Sign in</h1>
        <p className="mt-3 text-sm text-muted">Access your organisation's project workspace.</p>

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
          {error && <p role="alert" className="rounded-md bg-rosewash p-3 text-sm text-crimson-dark">{error}</p>}
          <button type="submit" disabled={submitting}
            className="button-primary w-full">
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </section>
    </main>
  );
}
