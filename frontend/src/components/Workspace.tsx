import { useEffect, useState } from 'react';
import { api, ApiError, errorMessage, type Project, type Session } from '../api';
import ProjectDetails from './ProjectDetails';

type Props = { session: Session; onSignOut: () => void };

export default function Workspace({ session, onSignOut }: Props) {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [selected, setSelected] = useState<Project | null>(null);
  const [error, setError] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const { user, permissions } = session;
  const roleLabel = user.role.charAt(0) + user.role.slice(1).toLowerCase();

  useEffect(() => {
    const controller = new AbortController();
    api<{ projects: Project[] }>('/projects', { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setProjects(result.projects); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) onSignOut();
        else setError(errorMessage(error));
      });
    return () => controller.abort();
  }, [onSignOut]);

  async function signOut() {
    setSigningOut(true);
    setError('');
    try {
      await api<void>('/auth/logout', { method: 'POST' });
      onSignOut();
    } catch (error) {
      setError(errorMessage(error));
      setSigningOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-lg bg-teal-800 text-sm font-bold text-white" aria-hidden="true">PC</div>
            <div><p className="font-semibold tracking-tight">Project Change Desk</p><p className="text-xs text-slate-500">{user.organization.name} workspace</p></div>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right"><p className="text-sm font-medium">{user.name}</p><p className="text-xs text-slate-500">{roleLabel}</p></div>
            <button onClick={signOut} disabled={signingOut} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-60">{signingOut ? 'Signing out…' : 'Sign out'}</button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
        {error && <p role="alert" className="mb-5 rounded-lg bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {selected ? (
          <ProjectDetails key={selected.id} project={selected} permissions={permissions} onBack={() => setSelected(null)} onSessionExpired={onSignOut} />
        ) : (
          <>
            <h1 className="text-3xl font-semibold tracking-tight">Projects</h1>
            <p className="mt-2 text-slate-500">{user.organization.name}'s real-estate projects</p>
            {projects === null && !error && <p role="status" className="mt-8 text-sm text-slate-500">Loading projects…</p>}
            {projects?.length === 0 && <p className="mt-8 rounded-xl bg-white p-5 text-sm text-slate-500">No projects in this workspace.</p>}
            <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {projects?.map((project) => (
                <button key={project.id} onClick={() => setSelected(project)} className="group rounded-xl border border-slate-200 bg-white p-5 text-left hover:border-teal-700/50 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-teal-700">
                  <h2 className="text-lg font-semibold tracking-tight">{project.name}</h2>
                  {project.description && <p className="mt-2 text-sm text-slate-500">{project.description}</p>}
                  <p className="mt-5 text-sm font-medium text-teal-800 group-hover:underline">Open project →</p>
                </button>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
