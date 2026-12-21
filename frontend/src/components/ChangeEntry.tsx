import type { ReactNode } from 'react';
import type { ComparisonChange, ProjectChange } from '../api';

function changeStatus(status: string) {
  if (status === 'PENDING') return 'Pending review';
  if (status === 'APPROVED') return 'Approved';
  return 'Rejected';
}

export default function ChangeEntry({ change, children }: { change: ComparisonChange | ProjectChange; children?: ReactNode }) {
  return (
    <li className="px-5 py-6 sm:px-7">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="font-display text-3xl">{change.field}</h3>
          {'comparison' in change && <p className="mt-1 text-xs text-muted">Version {change.comparison.oldVersion.versionNumber} to {change.comparison.newVersion.versionNumber}</p>}
        </div>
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
      {change.reviewDecisions.map(decision => (
        <div key={decision.id} className="mt-4 border-t border-rule pt-4 text-sm">
          <p className="font-semibold">{changeStatus(decision.decision)} by {decision.reviewer.name}</p>
          <p className="mt-1 text-xs text-muted"><time dateTime={decision.createdAt}>{new Date(decision.createdAt).toLocaleString()}</time></p>
          <p className="mt-2 whitespace-pre-wrap break-words">{decision.comment}</p>
        </div>
      ))}
      {children}
    </li>
  );
}
