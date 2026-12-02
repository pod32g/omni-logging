import { useEffect, useMemo, useRef, useState } from "react";

export interface Command {
  kind: "go" | "filter" | "act" | "search";
  label: string;
  run: () => void;
}

/** The view host currently shown in <main>. */
const shownView = () => document.querySelector<HTMLElement>("#content .lg-view-host:not([hidden])");

const KIND: Record<Command["kind"], string> = { go: "Go to", filter: "Filter", act: "Action", search: "Search" };

interface Props {
  open: boolean;
  commands: Command[];
  onClose: () => void;
  /** Offered as "Search for …" so the palette doubles as a query launcher. */
  onSearch: (term: string) => void;
}

/**
 * The command palette as an Omni UI `o-palette` (app-shell.md): a native modal
 * <dialog> holding a combobox over a listbox.
 *
 * React owns it rather than omni-ui.js: the bundle's palette only lists
 * omni/ product links, while this one holds the app's views, filters and a
 * search. The element is not given id="o-palette", so omni-ui.js leaves it
 * and ⌘K alone.
 */
export function CommandPalette({ open, commands, onClose, onSearch }: Props) {
  const [term, setTerm] = useState("");
  const [sel, setSel] = useState(0);
  const dlgRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const viewAtOpen = useRef<HTMLElement | null>(null);

  const items = useMemo<Command[]>(() => {
    const t = term.trim().toLowerCase();
    const matched = commands.filter((c) => !t || c.label.toLowerCase().includes(t));
    if (!t) return matched;
    return [{ kind: "search", label: `Search for “${term.trim()}”`, run: () => onSearch(term.trim()) }, ...matched];
  }, [term, commands, onSearch]);

  // The dialog is always mounted; `open` drives showModal()/close().
  useEffect(() => {
    const d = dlgRef.current;
    if (!d) return;
    if (open && !d.open) {
      returnTo.current = document.activeElement as HTMLElement | null;
      viewAtOpen.current = shownView();
      setTerm("");
      setSel(0);
      d.showModal();
      inputRef.current?.focus();
    } else if (!open && d.open) {
      d.close();
    }
  }, [open]);

  const choose = (i: number) => {
    const it = items[i];
    if (!it) return;
    onClose();
    it.run();
  };

  return (
    <dialog
      ref={dlgRef}
      className="o-palette"
      id="palette"
      aria-labelledby="pal-title"
      // Escape (the native cancel) and close() both end here.
      onClose={() => {
        onClose();
        // A command that switched views puts focus on the new view's heading;
        // otherwise focus goes back where it was (app-shell.md, focus
        // management). <body> is not a place to go back to.
        const back = returnTo.current;
        returnTo.current = null;
        const switched = shownView() !== viewAtOpen.current;
        if (!switched && back && back !== document.body && back.isConnected && back.getClientRects().length) back.focus();
        else shownView()?.querySelector<HTMLElement>("h1")?.focus();
      }}
      onClick={(e) => {
        // A click on the backdrop lands on the <dialog> itself.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <h2 className="o-visually-hidden" id="pal-title">Command palette</h2>
      <div className="o-palette__input-row">
        <input
          id="pal-input"
          ref={inputRef}
          className="o-palette__input"
          role="combobox"
          aria-expanded="true"
          aria-controls="pal-list"
          aria-autocomplete="list"
          aria-activedescendant={items.length ? `pal-opt-${sel}` : undefined}
          aria-label="Jump to a view, filter a level, or search"
          value={term}
          placeholder="Jump to a view, filter a level, or search…"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setTerm(e.target.value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            const n = Math.max(1, items.length);
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSel((s) => (s + 1) % n);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setSel((s) => (s - 1 + n) % n);
            } else if (e.key === "Home") {
              e.preventDefault();
              setSel(0);
            } else if (e.key === "End") {
              e.preventDefault();
              setSel(n - 1);
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(sel);
            }
          }}
        />
      </div>
      <ul className="o-palette__list" id="pal-list" role="listbox" aria-label="Commands">
        {items.map((it, i) => (
          <li
            key={it.kind + it.label}
            id={`pal-opt-${i}`}
            role="option"
            aria-selected={i === sel}
            className="o-palette__option"
            onMouseEnter={() => setSel(i)}
            onClick={() => choose(i)}
          >
            <span className="lg-pal-kind">{KIND[it.kind]}</span>
            <span className="lg-pal-label">{it.label}</span>
          </li>
        ))}
      </ul>
      {items.length === 0 && <p className="lg-pal-empty">No view or action matches “{term.trim()}”.</p>}
      <div className="o-palette__footer">
        <span>↑ ↓ move · Enter runs · Esc closes</span>
        <span className="o-palette__count" aria-live="polite">
          {items.length === 1 ? "1 result" : `${items.length} results`}
        </span>
      </div>
    </dialog>
  );
}
