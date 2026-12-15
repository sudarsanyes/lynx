export function BrandHeader() {
  return (
    <header className="brand-header">
      <a className="wordmark" href="/" aria-label="SIDE A home">
        side a<span className="wordmark-period">.</span>
      </a>
      {window.sideaDesktop && (
        <div className="desktop-window-actions">
          <span className="window-drag-cue" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <button
            className="window-close-button"
            type="button"
            aria-label="Close SIDE A"
            title="Close SIDE A"
            onClick={() => void window.sideaDesktop?.closeWindow()}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="m4 4 8 8m0-8-8 8" />
            </svg>
          </button>
        </div>
      )}
    </header>
  );
}
