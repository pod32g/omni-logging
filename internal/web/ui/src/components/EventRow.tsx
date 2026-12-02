import { useId, useState } from "react";
import type { LogEvent } from "../types";
import { fmtTime } from "../format";
import { levelStatus } from "../status";
import { StatusTag } from "./omni";

interface Props {
  event: LogEvent;
  isCursor?: boolean;
  onFilter: (term: string) => void;
}

/**
 * One event as a table row plus its details row (data-table.md, `expandable`).
 * The disclosure button is the keyboard and screen-reader way in; a click
 * anywhere on the line still toggles it, as it always has.
 *
 * The details row is an o-table__details (0.5.0), but React owns whether it is
 * open: its cell is only rendered when open, and j/k + Enter open it too. So
 * the button does not use data-o-toggle, which would flip `hidden` behind
 * React's back. The keyboard row is marked with data-o-cursor, not
 * aria-selected: it is a cursor, not a selection.
 */
export function EventRow({ event, isCursor, onFilter }: Props) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const lvl = (event.level ?? "info").toLowerCase();
  const message = event.message || event.raw || "";
  const meta: Record<string, unknown> = { source: event.source, ...(event.attributes ?? {}) };
  const time = fmtTime(event.timestamp);

  return (
    <>
      <tr
        className={`lg-row${open ? " is-open" : ""}`}
        data-testid="event-row"
        data-o-cursor={isCursor || undefined}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          setOpen((o) => !o);
        }}
      >
        <td className="o-table__secondary lg-ts">{time}</td>
        <td><StatusTag dot status={levelStatus(lvl)} word={lvl} /></td>
        <td className="o-table__secondary lg-ellipsis" title={event.service}>{event.service || "—"}</td>
        <td className="lg-msg" title={message}>{message}</td>
        <td className="lg-disclosure-cell">
          <button
            type="button"
            className="o-btn o-btn--quiet o-btn--icon o-btn--compact lg-disclosure"
            aria-expanded={open}
            aria-controls={detailsId}
            onClick={() => setOpen((o) => !o)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
            <span className="o-visually-hidden">Details of the {lvl} event at {time}</span>
          </button>
        </td>
      </tr>
      <tr className="o-table__details" id={detailsId} hidden={!open}>
        {open && (
          <td colSpan={5}>
            <div className="lg-attrs">
              {Object.entries(meta)
                .filter(([, v]) => v != null && v !== "")
                .map(([k, v]) => (
                  <button
                    type="button"
                    key={k}
                    className="o-btn o-btn--secondary o-btn--compact o-mono lg-attr"
                    title="Filter by this"
                    onClick={() =>
                      // Clicking narrows the search, which is the reason to have
                      // expanded the row in the first place.
                      onFilter(`${k === "source" ? "source" : "attr." + k}=${String(v)}`)
                    }
                  >
                    <span className="o-visually-hidden">Filter by </span>
                    <span className="lg-attr__key">{k}=</span>
                    {String(v)}
                  </button>
                ))}
            </div>
            {/* The copy button is not `hidden` as the spec ships it: that is for
                pages without the script, and this view only exists with it.
                omni-ui.js handles the click by delegation, so a row rendered
                later needs no omni.enhance(). */}
            <div className="o-code">
              <div className="o-code__bar">
                <span className="o-code__label">Raw event</span>
                <button type="button" className="o-btn o-btn--quiet o-btn--compact" data-o-copy="">
                  Copy<span className="o-visually-hidden"> the raw event</span>
                </button>
              </div>
              <pre>{JSON.stringify(event, null, 2)}</pre>
            </div>
          </td>
        )}
      </tr>
    </>
  );
}
