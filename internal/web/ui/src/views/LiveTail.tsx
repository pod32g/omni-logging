import { useEffect, useRef, useState } from "react";
import type { LogEvent } from "../types";
import { getToken } from "../api";
import { fmtNum } from "../format";
import type { Status as Tone } from "../status";
import { EventList } from "../components/EventList";
import { StatusTag } from "../components/omni";

/** How the stream state reads (status-tag.md: "Live" is ◆ info everywhere; no pulse). */
const STREAM: Record<"live" | "paused" | "reconnecting", { status: Tone; word: string; title: string }> = {
  live: { status: "info", word: "LIVE", title: "Connected" },
  paused: { status: "neutral", word: "PAUSED", title: "Paused — the stream is closed" },
  reconnecting: { status: "warning", word: "RECONNECTING", title: "The connection dropped; retrying" },
};

const MAX_ROWS = 500;

/** What the stream is actually doing, as opposed to what we wish it were doing. */
type Status = "connecting" | "live" | "reconnecting" | "paused";

interface Props {
  active: boolean;
  onFilter: (term: string) => void;
}

export function LiveTail({ active, onFilter }: Props) {
  const [filter, setFilter] = useState("");
  const [applied, setApplied] = useState("");
  const [paused, setPaused] = useState(false);
  const [events, setEvents] = useState<LogEvent[]>([]);
  const [streamed, setStreamed] = useState(0);
  const [eps, setEps] = useState(0);
  const [autoScroll, setAutoScroll] = useState(true);
  const [status, setStatus] = useState<Status>("connecting");

  const esRef = useRef<EventSource | null>(null);
  const epsWindow = useRef<number[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  // IDs already on screen. A reconnect can redeliver events — the server
  // resumes from Last-Event-ID, but a proxy that drops the header would replay
  // the whole backfill — and a duplicate id becomes a duplicate React key,
  // which leaves orphaned rows in the DOM and breaks the MAX_ROWS cap.
  const seen = useRef<Set<string>>(new Set());

  // The stream is opened only while the view is visible and unpaused, so
  // leaving the tab does not keep a subscriber (and its buffer) alive server-side.
  useEffect(() => {
    if (!active || paused) {
      esRef.current?.close();
      esRef.current = null;
      setStatus(paused ? "paused" : "connecting");
      return;
    }
    setStatus("connecting");
    const p = new URLSearchParams();
    if (applied) p.set("q", applied);
    // EventSource cannot set headers, which is why this endpoint alone accepts
    // the token as a parameter.
    const t = getToken();
    if (t) p.set("token", t);

    const es = new EventSource(`/api/v1/tail?${p.toString()}`);
    es.onopen = () => setStatus("live");
    es.onmessage = (msg) => {
      let e: LogEvent;
      try {
        e = JSON.parse(msg.data) as LogEvent;
      } catch {
        return;
      }
      // A redelivered event is not new traffic: counting it would inflate the
      // rate and duplicate the row.
      if (e.id && seen.current.has(e.id)) return;
      if (e.id) seen.current.add(e.id);

      setStatus("live");
      epsWindow.current.push(Date.now());
      setStreamed((n) => n + 1);
      setEvents((prev) => {
        const next = [e, ...prev].slice(0, MAX_ROWS);
        // Keep the id set bounded to what is actually on screen, or it grows
        // for the lifetime of the tab.
        if (seen.current.size > MAX_ROWS * 2) {
          seen.current = new Set(next.map((x) => x.id).filter(Boolean) as string[]);
        }
        return next;
      });
    };
    // EventSource retries on its own, but silently — saying "LIVE" through an
    // outage is how a dropped stream looks like no logs rather than no
    // connection.
    es.onerror = () => {
      setStatus(es.readyState === EventSource.CLOSED ? "connecting" : "reconnecting");
    };
    esRef.current = es;
    return () => {
      es.close();
      esRef.current = null;
    };
  }, [active, paused, applied]);

  useEffect(() => {
    const id = setInterval(() => {
      const cutoff = Date.now() - 1000;
      epsWindow.current = epsWindow.current.filter((t) => t >= cutoff);
      setEps(epsWindow.current.length);
    }, 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (autoScroll && listRef.current) listRef.current.scrollTop = 0;
  }, [events, autoScroll]);

  const shown = STREAM[status === "connecting" ? "reconnecting" : status];

  return (
    <section className="lg-view" id="view-tail" aria-labelledby="tail-title">
      <h1 className="o-visually-hidden" id="tail-title" tabIndex={-1}>Live tail</h1>
      <form
        className="o-filter-bar lg-toolbar"
        role="search"
        aria-label="Filter the stream"
        onSubmit={(e) => {
          e.preventDefault();
          setEvents([]);
          seen.current = new Set();
          setApplied(filter.trim());
        }}
      >
        <div className="o-field o-filter-bar__grow">
          <label className="o-visually-hidden" htmlFor="tail-q">Filter the stream</label>
          <div className="o-field__control">
            <span className="o-field__prefix" aria-hidden="true">
              <svg className="lg-icon-sm" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg>
            </span>
            <input
              id="tail-q"
              className="o-input lg-mono"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="service=checkout-api level!=debug"
              aria-describedby="tail-q-hint"
            />
            <span className="o-field__suffix" aria-hidden="true"><span className="o-kbd">enter</span></span>
          </div>
          <span className="o-visually-hidden" id="tail-q-hint">Press Enter to apply the filter.</span>
        </div>
        <button type="button" className="o-btn o-btn--secondary" id="tail-pause" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>
          {paused ? "Resume" : "Pause"}
        </button>
        {/* The stream state is announced from this region; the tag itself never is. */}
        <span className="lg-stream" id="tail-toggle" role="status" title={shown.title}>
          <StatusTag status={shown.status} word={shown.word} />
        </span>
      </form>

      <div className="lg-strip">
        <p className="lg-strip__stat"><strong id="eps">{fmtNum(eps)}</strong> <span className="o-caption">events/sec</span></p>
        <span className="lg-strip__divider" aria-hidden="true" />
        <p className="lg-strip__stat"><strong id="streamed">{fmtNum(streamed)}</strong> <span className="o-caption">streamed this session</span></p>
        <span className="lg-spacer" />
        <label className="o-check">
          <input type="checkbox" id="autoscroll" checked={autoScroll} onChange={(e) => setAutoScroll(e.target.checked)} />
          Auto-scroll
        </label>
      </div>

      <EventList
        events={events}
        label="Live events"
        onFilter={onFilter}
        listRef={listRef}
        empty={
          <div className="o-state o-state--empty" id="tail-empty">
            <span className="o-state__glyph" aria-hidden="true">○</span>
            <p className="o-state__title">No matching events yet</p>
            <p className="o-state__body">Recent history appears here, then new events stream in live.</p>
          </div>
        }
      />
    </section>
  );
}
