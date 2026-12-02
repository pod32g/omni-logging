import type { LogEvent } from "../types";
import { dayKey, dayLabel } from "../format";
import { EventRow } from "./EventRow";

interface Props {
  events: LogEvent[];
  /** The region's accessible name ("Search results", "Live events"). */
  label: string;
  cursorIdx?: number;
  wrap?: boolean;
  onFilter: (term: string) => void;
  listRef?: React.Ref<HTMLDivElement>;
  /** Shown in one full-width cell when there are no events. */
  empty?: React.ReactNode;
}

/**
 * The dense event list as an operator data table (data-table.md): the profile
 * gives it 28 px rows and mono figures. The date heads a row group whenever the
 * day changes, instead of being repeated on all 200 rows. The wrap is the one
 * scroller of the view.
 */
export function EventList({ events, label, cursorIdx, wrap, onFilter, listRef, empty }: Props) {
  // Group consecutive events by day, keeping each event's index for the cursor.
  const groups: { day: string; label: string; items: { e: LogEvent; i: number }[] }[] = [];
  events.forEach((e, i) => {
    const day = dayKey(e.timestamp);
    const last = groups[groups.length - 1];
    if (last && (last.day === day || !day)) last.items.push({ e, i });
    else groups.push({ day, label: day ? dayLabel(e.timestamp) : "", items: [{ e, i }] });
  });

  // Keyed by day, not position: live tail prepends rows, and a positional key
  // would remount every group (and close every open row) on each new event.
  const seen = new Map<string, number>();
  const keyOf = (day: string) => {
    const n = seen.get(day) ?? 0;
    seen.set(day, n + 1);
    return n ? `${day}#${n}` : day || "undated";
  };

  return (
    <div
      className={`o-table-wrap lg-events${wrap ? " lg-events--wrap" : ""}`}
      ref={listRef}
      id="rows"
      role="region"
      aria-label={label}
      tabIndex={0}
    >
      <table className="o-table lg-events__table">
        <colgroup>
          <col className="lg-col-ts" />
          <col className="lg-col-level" />
          <col className="lg-col-svc" />
          <col />
          <col className="lg-col-disclosure" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Time</th>
            <th scope="col">Level</th>
            <th scope="col">Service</th>
            <th scope="col">Message</th>
            <th scope="col"><span className="o-visually-hidden">Details</span></th>
          </tr>
        </thead>
        {groups.map((g) => (
          <tbody key={keyOf(g.day)}>
            {g.label && (
              <tr className="lg-day">
                <th scope="rowgroup" colSpan={5}>{g.label}</th>
              </tr>
            )}
            {g.items.map(({ e, i }) => (
              <EventRow key={e.id || `${e.timestamp}-${i}`} event={e} isCursor={i === cursorIdx} onFilter={onFilter} />
            ))}
          </tbody>
        ))}
        {events.length === 0 && empty && (
          <tbody>
            <tr className="lg-empty-row">
              <td colSpan={5}>{empty}</td>
            </tr>
          </tbody>
        )}
      </table>
    </div>
  );
}
