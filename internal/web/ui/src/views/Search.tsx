import { useCallback, useEffect, useRef, useState } from "react";
import type { AggResult, Facet, LogEvent, SearchResult, StatsResult } from "../types";
import { apiGet, bucketFor, download, searchURL, Unauthorized } from "../api";
import { hasPipeline, hasTimeDirective, toggleTerm, withRange, addTerm } from "../query";
import { fmtCell, fmtNum } from "../format";
import { Histogram } from "../components/Histogram";
import { EventList } from "../components/EventList";
import { FilterBar } from "../components/FilterBar";
import { Notice } from "../components/omni";
import { RANGES, rangePeriod } from "../ranges";

const PAGE = 200;

export interface SearchHandle {
  setQuery: (q: string, range?: string) => void;
}

interface Props {
  active: boolean;
  /** Single-key shortcuts (j/k/Enter here) are on; see prefs.ts. */
  singleKeys: boolean;
  onUnauthorized: () => void;
  handleRef: React.MutableRefObject<SearchHandle | null>;
}

export function Search({ active, singleKeys, onUnauthorized, handleRef }: Props) {
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [range, setRange] = useState("1h");
  const [order, setOrder] = useState("newest");
  const [wrap, setWrap] = useState(false);

  const [events, setEvents] = useState<LogEvent[]>([]);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [stats, setStats] = useState<StatsResult | null>(null);
  const [agg, setAgg] = useState<AggResult | null>(null);
  const [aggError, setAggError] = useState("");
  const [cursor, setCursor] = useState("");
  const [hover, setHover] = useState("");
  const [cursorIdx, setCursorIdx] = useState(-1);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState("");

  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const isAgg = hasPipeline(query);

  const run = useCallback(
    async (q: string, r: string, o: string) => {
      const p = { q, range: r, order: o };
      try {
        if (hasPipeline(q)) {
          const [a, s] = await Promise.all([
            apiGet<AggResult>(searchURL("/api/v1/aggregate", p)),
            apiGet<StatsResult>(searchURL("/api/v1/search/stats", p) + "&interval=" + bucketFor(r)),
          ]);
          setAgg(a);
          setAggError("");
          setStats(s);
          setEvents([]);
          setResult(null);
          setCursor("");
        } else {
          const [res, s] = await Promise.all([
            apiGet<SearchResult>(searchURL("/api/v1/search", p) + `&limit=${PAGE}`),
            apiGet<StatsResult>(searchURL("/api/v1/search/stats", p) + "&interval=" + bucketFor(r)),
          ]);
          setEvents(res.events ?? []);
          setResult(res);
          setCursor(res.next_cursor ?? "");
          setStats(s);
          setAgg(null);
          setAggError("");
        }
        setCursorIdx(-1);
        setLoaded(true);
        setFailed("");
      } catch (e) {
        if (e instanceof Unauthorized) onUnauthorized();
        else if (hasPipeline(q)) setAggError((e as Error).message);
        else setFailed((e as Error).message);
      }
    },
    [onUnauthorized],
  );

  // Load once the view is first shown, rather than at boot — the Overview is
  // the landing page, and a search nobody asked for is a wasted query.
  useEffect(() => {
    if (active && !loaded) run(query, range, order);
  }, [active, loaded, query, range, order, run]);

  const apply = useCallback(
    (q: string, r = range, o = order) => {
      setQuery(q);
      setDraft(q);
      setRange(r);
      setOrder(o);
      run(q, r, o);
    },
    [range, order, run],
  );

  // Lets the shell drive the view: palette actions, overview click-throughs.
  useEffect(() => {
    handleRef.current = { setQuery: (q, r) => apply(q, r ?? range) };
  }, [apply, handleRef, range]);

  // j/k/Enter over the result list while this view is shown. j and k move the
  // cursor and focus that row's disclosure button, so the position is where
  // keyboard and screen-reader focus is; Enter on it opens the row natively.
  useEffect(() => {
    if (!active || !singleKeys) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
      const rows = () => listRef.current?.querySelectorAll<HTMLElement>("tr[data-testid=event-row]");
      if (e.key === "j" || e.key === "k") {
        e.preventDefault();
        setCursorIdx((i) => {
          const next = Math.max(0, Math.min(events.length - 1, i + (e.key === "j" ? 1 : -1)));
          rows()?.[next]?.querySelector<HTMLButtonElement>("button.lg-disclosure")?.focus();
          return next;
        });
      } else if (e.key === "Enter" && cursorIdx >= 0 && t?.tagName !== "BUTTON" && t?.tagName !== "A") {
        e.preventDefault();
        rows()?.[cursorIdx]?.querySelector<HTMLButtonElement>("button.lg-disclosure")?.click();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active, singleKeys, events.length, cursorIdx]);

  // Focus the box when the shell asks for it (the "/" shortcut).
  useEffect(() => {
    const onFocus = () => inputRef.current?.focus();
    window.addEventListener("omnilog:focus-search", onFocus);
    return () => window.removeEventListener("omnilog:focus-search", onFocus);
  }, []);

  async function loadMore() {
    if (!cursor) return;
    try {
      const res = await apiGet<SearchResult>(
        searchURL("/api/v1/search", { q: query, range, order }) +
          `&limit=${PAGE}&after=${encodeURIComponent(cursor)}`,
      );
      setEvents((prev) => [...prev, ...(res.events ?? [])]);
      setResult(res);
      setCursor(res.next_cursor ?? "");
    } catch (e) {
      if (e instanceof Unauthorized) onUnauthorized();
      else console.error(e);
    }
  }

  const overridden = hasTimeDirective(draft);
  const levels: Facet[] = stats?.facets?.level ?? [];
  const services: Facet[] = stats?.facets?.service ?? [];
  const total = result ? fmtNum(result.total) + (result.total_capped ? "+" : "") : "0";


  return (
    <section className="lg-view" id="view-search" aria-labelledby="search-title">
      <h1 className="o-visually-hidden" id="search-title" tabIndex={-1}>Search</h1>
      {/* The query row as an Omni UI filter bar: the field takes the spare width,
          the rest keep theirs, and the row wraps on narrow windows. */}
      <form
        className="o-filter-bar lg-toolbar"
        id="search-form"
        role="search"
        aria-label="Search the logs"
        onSubmit={(e) => {
          e.preventDefault();
          apply(draft);
        }}
      >
        <div className="o-field o-filter-bar__grow">
          <label className="o-visually-hidden" htmlFor="q">Query</label>
          <div className="o-field__control">
            <span className="o-field__prefix" aria-hidden="true">
              <svg className="lg-icon-sm" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg>
            </span>
            <input
              id="q"
              ref={inputRef}
              className="o-input o-mono"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="level=error service=checkout-api timeout"
              aria-describedby={overridden ? "range-override" : undefined}
            />
            {singleKeys && <span className="o-field__suffix" aria-hidden="true"><span className="o-kbd">/</span></span>}
          </div>
        </div>
        <div className="o-field">
          <label className="o-visually-hidden" htmlFor="range">Time range</label>
          <select
            id="range"
            className="o-input"
            value={range}
            onChange={(e) => apply(draft, e.target.value)}
            aria-describedby={overridden ? "range-override" : undefined}
          >
            {RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </div>
        <button type="submit" className="o-btn o-btn--primary" id="search-btn">Search</button>
        {overridden && (
          <span className="o-caption lg-note" id="range-override">The query sets its own time range, so the picker is ignored.</span>
        )}
      </form>

      <FilterBar
        levels={levels}
        services={services}
        query={draft}
        onToggleTerm={(t) => apply(toggleTerm(draft, t))}
      />

      <section className="lg-hist" id="hist-panel" aria-labelledby="hist-title">
        <div className="lg-hist__head">
          <h2 className="lg-hist__title" id="hist-title">Events over time</h2>
          <span className="lg-hist__hover" id="hist-sub">{hover}</span>
          <span className="lg-spacer" />
          <span className="lg-hist__total">
            <strong id="hist-count">{fmtNum(stats?.total)}</strong>
            <span id="hist-took" className="o-caption"> events · {stats?.took_ms ?? 0}ms</span>
          </span>
        </div>
        <Histogram
          buckets={stats?.histogram ?? []}
          period={hasTimeDirective(query) ? "in the range the query sets" : rangePeriod(range)}
          hint="drag to zoom a time range"
          loaded={loaded}
          onHover={setHover}
          onSelect={(from, to) => apply(withRange(draft, from, to))}
        />
      </section>

      <div className="lg-results-bar">
        <p className="lg-results-bar__count" role="status">
          <strong id="match-count">
            {isAgg
              ? `${fmtNum(agg?.rows?.length ?? 0)} ${agg?.rows?.length === 1 ? "row" : "rows"}`
              : `${total} matching events`}
          </strong>{" "}
          <span id="match-sub" className="o-caption">
            {isAgg
              ? `${agg?.took_ms ?? 0}ms`
              : result && (result.total_capped || events.length < result.total)
                ? `showing ${fmtNum(events.length)}`
                : ""}
          </span>
        </p>
        {!isAgg && (
          <div className="lg-results-bar__actions">
            {/* A display setting of the list below, as Live tail's Auto-scroll is. */}
            <label className="o-check" htmlFor="wrap-lines">
              <input type="checkbox" id="wrap-lines" checked={wrap} onChange={(e) => setWrap(e.target.checked)} />
              Wrap lines
            </label>
            <button
              type="button"
              className="o-btn o-btn--secondary"
              id="export-ndjson"
              title="Download all matches as NDJSON"
              onClick={() =>
                download(searchURL("/api/v1/export", { q: query, range, order }) + "&format=ndjson", "omnilog-export.ndjson")
              }
            >
              Export NDJSON
            </button>
            <button
              type="button"
              className="o-btn o-btn--secondary"
              id="export-csv"
              title="Download all matches as CSV"
              onClick={() =>
                download(searchURL("/api/v1/export", { q: query, range, order }) + "&format=csv", "omnilog-export.csv")
              }
            >
              Export CSV
            </button>
            <button
              type="button"
              className="o-btn o-btn--secondary"
              id="order-chip"
              onClick={() => apply(draft, range, order === "newest" ? "oldest" : "newest")}
            >
              {order === "newest" ? "Newest first" : "Oldest first"}
              <svg className="lg-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
            </button>
          </div>
        )}
      </div>

      {failed && (
        <Notice status="critical" title="The search failed." role="alert"
                action={<button type="button" className="o-btn o-btn--secondary" onClick={() => run(query, range, order)}>Try again</button>}>
          {failed}
        </Notice>
      )}

      {isAgg ? (
        <>
          {aggError && <Notice status="critical" title="The aggregation failed." id="agg-note" role="alert">{aggError}</Notice>}
          {!aggError && agg?.truncated && (
            <Notice status="warning" id="agg-note">
              Showing the largest groups only — more groups matched than can be returned. Narrow the query or group by a lower-cardinality field.
            </Notice>
          )}
          <div className="o-table-wrap lg-scroll lg-agg" id="agg-wrap" role="region" aria-label="Aggregation results" tabIndex={0}>
            <table className="o-table" id="agg-table">
              <thead>
                <tr>
                  {(agg?.columns ?? []).map((c, j) => (
                    <th key={c} scope="col" className={j >= (agg?.group_columns ?? 0) ? "o-table__num" : undefined}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(agg?.rows ?? []).map((r, i) => {
                  const firstMeasure = agg?.group_columns ?? 0;
                  const max = Math.max(
                    1,
                    ...(agg?.rows ?? []).map((rr) => (typeof rr[firstMeasure] === "number" ? (rr[firstMeasure] as number) : 0)),
                  );
                  return (
                    <tr key={i}>
                      {r.map((v, j) => (
                        <td key={j} className={typeof v === "number" ? "o-table__num" : undefined}>
                          {typeof v === "number" && j === firstMeasure && (
                            <span className="lg-barfill" aria-hidden="true" style={{ width: Math.max(2, Math.round((v / max) * 60)) }} />
                          )}
                          {fmtCell(v)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!aggError && loaded && !(agg?.rows ?? []).length && (
              <div className="o-state o-state--empty">
                <span className="o-state__glyph" aria-hidden="true">○</span>
                <p className="o-state__title">No matching events</p>
                <p className="o-state__body">Nothing in this time range matches the query.</p>
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <EventList
            events={events}
            label="Search results"
            cursorIdx={cursorIdx}
            wrap={wrap}
            listRef={listRef}
            onFilter={(t) => apply(addTerm(draft, t))}
            empty={
              loaded && !failed ? (
                <div className="o-state o-state--empty" id="search-empty">
                  <span className="o-state__glyph" aria-hidden="true">○</span>
                  <p className="o-state__title">No matching events</p>
                  <p className="o-state__body">Adjust your query or time range.</p>
                </div>
              ) : null
            }
          />
          {cursor && (
            <div className="lg-list-foot">
              <button type="button" className="o-btn o-btn--secondary" id="load-more" onClick={loadMore}>Load more</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
