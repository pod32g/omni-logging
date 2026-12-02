import type { ViewName } from "../types";

const NAV: { id: ViewName; label: string }[] = [
  { id: "dash", label: "Overview" },
  { id: "search", label: "Search" },
  { id: "tail", label: "Live tail" },
  { id: "alerts", label: "Alerts" },
  { id: "settings", label: "Settings" },
];

const isApple = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

interface Props {
  view: ViewName;
  paletteOpen: boolean;
  tokenOpen: boolean;
  onNav: (v: ViewName) => void;
  onOpenPalette: () => void;
  onToggleToken: () => void;
}

/**
 * The top-bar shell in operator mode (app-shell.md, top-bar variant):
 * skip link, brand, the omni/ switcher, the five views, the command trigger
 * and the admin token. The views are client state, not routes, so the nav
 * items are buttons that carry aria-current="page" (button.o-shell__link,
 * 0.5.0).
 */
export function AppBar({ view, paletteOpen, tokenOpen, onNav, onOpenPalette, onToggleToken }: Props) {
  return (
    <header className="o-shell__bar lg-bar">
      <a className="o-skip" href="#content">Skip to content</a>
      <div className="o-shell__brand">
        <span className="lg-mark" aria-hidden="true"><span /><span /><span /></span>
        <span className="o-shell__brand-name">Omni-logging</span>
      </div>
      {/* No-JS baseline of the switcher: the Omni-Link directory. ⌘K stays with
          this app's own palette, which holds its views and actions. */}
      <a className="o-switcher" href="http://omni/">
        <span className="o-switcher__prefix">omni/</span>
        <span className="o-switcher__label">Go to…</span>
      </a>
      <nav className="o-shell__topnav" aria-label="Main">
        <ul className="o-shell__nav">
          {NAV.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                className="o-shell__link"
                data-view={n.id}
                aria-current={view === n.id ? "page" : undefined}
                onClick={() => onNav(n.id)}
              >
                {n.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="o-shell__account lg-bar__end">
        {/* An attribute label, not a status: nothing measures it. */}
        <span className="o-attr" id="env-pill">production</span>
        <button
          type="button"
          className="o-btn o-btn--secondary o-btn--compact"
          id="palette-btn"
          aria-haspopup="dialog"
          aria-expanded={paletteOpen}
          aria-keyshortcuts="Meta+K Control+K"
          onClick={onOpenPalette}
        >
          <span className="o-visually-hidden">Command palette</span>
          <span className="o-kbd" aria-hidden="true">{isApple ? "⌘K" : "Ctrl K"}</span>
        </button>
        <button
          type="button"
          className="o-btn o-btn--quiet o-btn--compact"
          id="token-btn"
          aria-expanded={tokenOpen}
          aria-controls="token-bar"
          onClick={onToggleToken}
        >
          Admin token
        </button>
      </div>
    </header>
  );
}
