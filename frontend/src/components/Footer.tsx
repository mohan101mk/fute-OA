export default function Footer() {
  return (
    <footer className="border-t border-rule bg-paper text-ink">
      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-sm">
            <img
              src="/fute-logo.png"
              alt="FUTÉ Services"
              width="504"
              height="161"
              className="h-auto w-24 object-contain"
            />
            <p className="mt-3 font-display text-xl leading-snug text-ink">
              The Real Estate Buyer Experience Company
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Project Change Desk is a synthetic demonstration workspace for reviewing design brief revisions across departments.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:items-end sm:text-right">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted">
              India · Singapore · UAE · Australia
            </p>
            <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2 text-sm sm:justify-end">
              <a
                href="https://futeservices.com/"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-ink underline-offset-4 hover:text-crimson hover:underline"
              >
                futeservices.com
              </a>
              <a
                href="https://github.com/mohan101mk/fute-OA"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-ink underline-offset-4 hover:text-crimson hover:underline"
              >
                GitHub repository
              </a>
            </nav>
          </div>
        </div>

        <div className="mt-7 flex flex-col gap-2 border-t border-rule pt-4 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 Project Change Desk</p>
          <p>Visual direction inspired by FUTÉ Services · Synthetic assessment data only</p>
        </div>
      </div>
    </footer>
  );
}
