import { useEffect, useState } from 'react';
import { api, ApiError, errorMessage, type Project, type Session } from '../api';
import ProjectDetails from './ProjectDetails';
import DepartmentAlerts from './DepartmentAlerts';
import Brand from './Brand';
import Footer from './Footer';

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
    <div className="flex min-h-screen flex-col bg-ivory text-ink">
      <header className="border-b border-rule bg-paper">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Brand subtitle={user.organization.name + ' workspace'} />
          <div className="flex items-center gap-4">
            <div className="text-right"><p className="text-sm font-medium">{user.name}</p><p className="text-xs text-muted">{roleLabel}</p></div>
            <button onClick={signOut} disabled={signingOut} className="button-secondary">{signingOut ? 'Signing out…' : 'Sign out'}</button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:px-8 sm:py-12">
        {error && <p role="alert" className="mb-5 rounded-md bg-rosewash p-4 text-sm text-crimson-dark">{error}</p>}
        {selected ? (
          <ProjectDetails key={selected.id} project={selected} permissions={permissions} onBack={() => setSelected(null)} onSessionExpired={onSignOut} />
        ) : (
          <>
            <h1 className="font-display text-5xl leading-tight">Projects</h1>
            <p className="mt-2 text-muted">{user.organization.name}'s real-estate projects</p>
            {projects === null && !error && <p role="status" className="mt-8 text-sm text-muted">Loading projects…</p>}
            {projects?.length === 0 && <p className="mt-8 border border-rule bg-paper p-5 text-sm text-muted">No projects in this workspace.</p>}
            {permissions.includes('view_alerts') && <div className="mt-7"><DepartmentAlerts canReview={permissions.includes('review_changes')} onSessionExpired={onSignOut} onOpenProject={projects ? id => setSelected(projects.find(project => project.id === id) ?? null) : undefined} /></div>}
            <div className="mt-7 divide-y divide-rule border-y border-rule bg-paper">
              {projects?.map((project) => (
                <button key={project.id} onClick={() => setSelected(project)} className="group flex w-full flex-wrap items-center justify-between gap-4 p-5 text-left hover:bg-ivory sm:p-6">
                  <div>
                    <h2 className="font-display text-3xl leading-tight">{project.name}</h2>
                    {project.description && <p className="mt-1 text-sm text-muted">{project.description}</p>}
                  </div>
                  <span className="text-sm font-semibold text-crimson group-hover:underline">Open project</span>
                </button>
              ))}
            </div>
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
