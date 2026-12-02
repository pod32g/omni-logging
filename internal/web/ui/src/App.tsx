import { useCallback, useEffect, useRef, useState } from "react";
import type { ViewName } from "./types";
import { setToken } from "./api";
import { AppBar } from "./components/AppBar";
import { CommandPalette, type Command } from "./components/CommandPalette";
import { Overview } from "./views/Overview";
import { Search, type SearchHandle } from "./views/Search";
import { LiveTail } from "./views/LiveTail";
import { Alerts } from "./views/Alerts";
import { Settings } from "./views/Settings";
import { getSingleKeys, setSingleKeys } from "./prefs";

// The operator profile is always dark (omni-ui ADR 0001 D6), so there is no
// theme choice any more. The old choice is forgotten rather than left behind.
try { localStorage.removeItem("omnilog_theme"); } catch { /* ignore */ }

export function App() {
  const [view, setView] = useState<ViewName>("dash");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [tokenBar, setTokenBar] = useState(false);
  const [tokenDraft, setTokenDraft] = useState("");
  const [singleKeys, setSingleKeysState] = useState(getSingleKeys);
  const searchRef = useRef<SearchHandle | null>(null);

  const goSearch = useCallback((q: string, range?: string) => {
    setView("search");
    // The view may be mounting for the first time, so let it commit before
    // driving it.
    queueMicrotask(() => searchRef.current?.setQuery(q, range));
  }, []);

  const onSingleKeys = useCallback((on: boolean) => {
    setSingleKeys(on);
    setSingleKeysState(on);
  }, []);

  // Global keys. Anything typed into a field is left alone, so these never
  // steal a keystroke from the query box. ⌘K/Ctrl+K always works; the
  // single-key shortcuts (/, g then a letter) can be turned off in Settings
  // (WCAG 2.1.4, app-shell.md).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const inField = !!t && ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName);

      // Another modal dialog (a delete confirm) owns the keyboard while open:
      // no palette on top of it and no view change underneath it.
      const otherDialog = !paletteOpen && !!document.querySelector("dialog[open]");
      if (otherDialog) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(true);
        return;
      }
      if (e.key === "Escape") {
        // The palette is a native modal dialog and closes itself on Escape.
        if (inField && !paletteOpen) t!.blur();
        return;
      }
      if (inField || paletteOpen || !singleKeys || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "/") {
        e.preventDefault();
        setView("search");
        queueMicrotask(() => window.dispatchEvent(new Event("omnilog:focus-search")));
        return;
      }
      if (e.key === "g") {
        const onNext = (ev: KeyboardEvent) => {
          const map: Record<string, ViewName> = { o: "dash", s: "search", t: "tail", a: "alerts", c: "settings" };
          if (map[ev.key]) { ev.preventDefault(); setView(map[ev.key]); }
          window.removeEventListener("keydown", onNext, true);
        };
        window.addEventListener("keydown", onNext, true);
        setTimeout(() => window.removeEventListener("keydown", onNext, true), 900);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [paletteOpen, singleKeys]);

  const commands: Command[] = [
    { kind: "go", label: "Overview", run: () => setView("dash") },
    { kind: "go", label: "Search", run: () => setView("search") },
    { kind: "go", label: "Live tail", run: () => setView("tail") },
    { kind: "go", label: "Alerts", run: () => setView("alerts") },
    { kind: "go", label: "Settings", run: () => setView("settings") },
    { kind: "filter", label: "Only errors", run: () => goSearch("level=(error,fatal)") },
    { kind: "filter", label: "Only warnings", run: () => goSearch("level=warn") },
    { kind: "filter", label: "Clear the query", run: () => goSearch("") },
    { kind: "act", label: "Set the admin token", run: () => setTokenBar(true) },
  ];

  const onUnauthorized = useCallback(() => setTokenBar(true), []);

  return (
    <div className="o-shell lg-shell">
      <AppBar
        view={view}
        paletteOpen={paletteOpen}
        tokenOpen={tokenBar}
        onNav={setView}
        onOpenPalette={() => setPaletteOpen(true)}
        onToggleToken={() => setTokenBar((v) => !v)}
      />

      {tokenBar && (
        <div className="o-notice o-notice--warning o-notice--page lg-token" id="token-bar">
          <span className="o-notice__glyph" aria-hidden="true">▲</span>
          <form
            className="o-notice__content lg-token__form"
            onSubmit={(e) => {
              e.preventDefault();
              setToken(tokenDraft.trim());
              setTokenBar(false);
              location.reload();
            }}
          >
            <label className="o-notice__message" htmlFor="token-input">
              This server requires an admin token to query logs.
            </label>
            <div className="lg-token__row">
              <input
                id="token-input" className="o-input" type="password" placeholder="admin token" value={tokenDraft}
                autoComplete="off" onChange={(e) => setTokenDraft(e.target.value)}
              />
              <button id="token-save" type="submit" className="o-btn o-btn--primary">Save</button>
            </div>
          </form>
        </div>
      )}

      {/* Views stay mounted so switching back does not refetch or lose scroll;
          each is told whether it is the active one. */}
      <main className="o-shell__main lg-main" id="content" tabIndex={-1}>
        <div className="lg-view-host" hidden={view !== "dash"}>
          <Overview active={view === "dash"} onUnauthorized={onUnauthorized} onSearch={goSearch} />
        </div>
        <div className="lg-view-host" hidden={view !== "search"}>
          <Search active={view === "search"} singleKeys={singleKeys} onUnauthorized={onUnauthorized} handleRef={searchRef} />
        </div>
        <div className="lg-view-host" hidden={view !== "tail"}>
          <LiveTail active={view === "tail"} onFilter={(t) => goSearch(t)} />
        </div>
        <div className="lg-view-host" hidden={view !== "alerts"}>
          <Alerts active={view === "alerts"} onUnauthorized={onUnauthorized} />
        </div>
        <div className="lg-view-host" hidden={view !== "settings"}>
          <Settings active={view === "settings"} singleKeys={singleKeys} onSingleKeys={onSingleKeys} onUnauthorized={onUnauthorized} />
        </div>
      </main>

      <CommandPalette
        open={paletteOpen}
        commands={commands}
        onClose={() => setPaletteOpen(false)}
        onSearch={(term) => goSearch(term)}
      />
    </div>
  );
}
