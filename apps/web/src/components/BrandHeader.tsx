interface BrandHeaderProps {
  showMiniPlayerToggle?: boolean;
  onToggleMiniPlayer?: () => void;
}

export function BrandHeader({ showMiniPlayerToggle = false, onToggleMiniPlayer }: BrandHeaderProps) {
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
          {showMiniPlayerToggle && (
            <button
              className="window-mini-player-button"
              type="button"
              aria-label="Open always-on-top mini player"
              title="Open mini player"
              onClick={onToggleMiniPlayer}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <rect x="1.75" y="2.25" width="12.5" height="11.5" rx=".5" />
                <path d="M7 8.5h5.5V12H7zM7 2.5v3h3" />
              </svg>
            </button>
          )}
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
