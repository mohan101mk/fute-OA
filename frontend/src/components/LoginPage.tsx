import { useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage, postJson, type DemoAccount, type Session } from '../api';
import Brand from './Brand';
import Footer from './Footer';

const inputClass = 'field-input';

export default function LoginPage({ onSignIn }: { onSignIn: (session: Session) => void }) {
  const [organization, setOrganization] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [demoChoice, setDemoChoice] = useState('');
  const [showDemoPassword, setShowDemoPassword] = useState(false);
  const activeDemo = demoAccounts.find(account => account.email === demoChoice);

  useEffect(() => {
    const controller = new AbortController();
    api<{ accounts: DemoAccount[] }>('/auth/demo-accounts', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setDemoAccounts(result.accounts); })
      .catch(() => { /* Manual sign-in remains available. */ });
    return () => controller.abort();
  }, []);

  function chooseDemo(email: string) {
    setDemoChoice(email);
    setShowDemoPassword(false);
    const account = demoAccounts.find(candidate => candidate.email === email);
    if (!account) return;
    setOrganization(account.organization);
    setEmail(account.email);
    setPassword(account.password);
    setError('');
  }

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
    <div className="flex min-h-screen flex-col bg-ivory text-ink">
      <main className="flex flex-1 items-center justify-center px-5 py-10">
        <section className="w-full max-w-md border border-rule bg-paper p-7 sm:p-10" aria-labelledby="sign-in-heading">
        <div className="mb-9 border-b border-rule pb-5">
          <Brand />
        </div>
        <h1 id="sign-in-heading" className="font-display text-5xl leading-none">Sign in</h1>
        <p className="mt-3 text-sm text-muted">Access your organisation's project workspace.</p>

        {demoAccounts.length > 0 && (
          <div className="mt-6 border border-rule bg-ivory p-4">
            <label htmlFor="demo-account" className="mb-1.5 block text-sm font-semibold">Try a demo account</label>
            <select id="demo-account" className="field-input" value={demoChoice} onChange={event => chooseDemo(event.target.value)}>
              <option value="">Choose an organisation and role</option>
              {['alpha', 'beta'].map(slug => (
                <optgroup key={slug} label={slug === 'alpha' ? 'Alpha' : 'Beta'}>
                  {demoAccounts.filter(account => account.organization === slug).map(account => <option key={account.email} value={account.email}>{account.name} · {account.email}</option>)}
                </optgroup>
              ))}
            </select>
            {activeDemo && <div className="mt-3 space-y-1 text-xs text-muted">
              <p className="break-all">{activeDemo.email}</p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 break-all">{showDemoPassword ? activeDemo.password : 'Password filled automatically'}</span>
                <button type="button" className="font-semibold text-crimson hover:underline" onClick={() => setShowDemoPassword(previous => !previous)}>{showDemoPassword ? 'Hide password' : 'Show password'}</button>
              </div>
            </div>}
          </div>
        )}

        <form className="mt-6 space-y-4" onSubmit={signIn}>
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
      <Footer />
    </div>
  );
}
