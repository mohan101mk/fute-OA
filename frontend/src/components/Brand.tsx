export default function Brand({ subtitle }: { subtitle?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <img src="/fute-logo.png" alt="FUTÉ Services" width="504" height="161" className="h-auto w-24 shrink-0 object-contain sm:w-28" />
      <div className="min-w-0 border-l border-rule pl-3">
        <p className="text-sm font-semibold leading-tight tracking-tight text-ink">Project Change Desk</p>
        {subtitle && <p className="mt-1 text-xs text-muted">{subtitle}</p>}
      </div>
    </div>
  );
}
