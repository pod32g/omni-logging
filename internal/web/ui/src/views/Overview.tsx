import { useCallback, useEffect, useState } from "react";
import type { AlertRule, LogEvent, SearchResult, StatsResult } from "../types";
import { apiGet, bucketFor, Unauthorized } from "../api";
import { fmtClock, fmtNum, fmtTime } from "../format";
import { levelStatus, ruleStatus, worst, type Status } from "../status";
import { Histogram } from "../components/Histogram";
import { Notice, StatusTag } from "../components/omni";
import { RANGES, rangePeriod } from "../ranges";

interface Props {
  active: boolean;
  onUnauthorized: () => void;
  onSearch: (query: string, range: string) => void;
}

function levelCount(stats: StatsResult | null, lvl: string): number {
  return stats?.facets?.level?.find((f) => f.value === lvl)?.count ?? 0;
}

export function Overview({ active, onUnauthorized, onSearch }: Props) {
  const [range, setRange] = useState("1h");
  const [stats, setStats] = useState<StatsResult | null>(null);
  const [rules, setRules] = useState<AlertRule[]>([]);
  const [errors, setErrors] = useState<LogEvent[]>([]);
  const [failed, setFailed] = useState("");
  // Until the first load succeeds the numbers are unknown, not zero
  // (states.md: never show 0 or "all clear" when the request failed).
  const [loaded, setLoaded] = useState(false);
  const n = (v: number | undefined) => (loaded ? fmtNum(v) : "—");

  const load = useCallback(async () => {
    try {
      const [s, a, e] = await Promise.all([
        apiGet<StatsResult>(`/api/v1/search/stats?last=${range}&interval=${bucketFor(range)}`),
        apiGet<{ rules: AlertRule[] | null }>("/api/v1/alerts").catch(() => ({ rules: [] })),
        apiGet<SearchResult>(
          `/api/v1/search?q=${encodeURIComponent("level=(error,fatal)")}&last=${range}&limit=8`,
        ).catch<SearchResult>(() => ({ events: [], count: 0, total: 0 })),
      ]);
      setStats(s);
      setLoaded(true);
      setRules(a.rules ?? []);
      setErrors(e.events ?? []);
      setFailed("");
    } catch (err) {
      if (err instanceof Unauthorized) onUnauthorized();
      else setFailed((err as Error).message);
    }
  }, [range, onUnauthorized]);

  useEffect(() => {
    if (active) load();
  }, [active, load]);

  const errCount = levelCount(stats, "error") + levelCount(stats, "fatal");
  const warnCount = levelCount(stats, "warn");
  const firingRules = rules.filter((r) => r.state === "firing");
  const firingStatus = worst(firingRules.map((r) => ruleStatus(r.state, r.severity)));
  const services = stats?.facets?.service ?? [];
  const maxSvc = Math.max(1, ...services.map((s) => s.count));
  const hist = stats?.histogram ?? [];

  // Stat tiles (stat-tile.md): the value is never coloured; a status, when
  // there is one, is a glyph-and-word tag in the meta line. A tile that
  // searches is a link tile (o-stat--link, 0.5.0) as a whole; the views are
  // client state, so it is a button rather than an <a> (button.o-stat--link is
  // reset since 0.6.0). A link tile cannot sit in a <dl>, so the strip is a
  // <div> of spans, as the spec writes it.
  const tile = (k: string, v: string, meta: React.ReactNode, onClick?: () => void) => {
    const body = (
      <>
        <span className="o-stat__label">{k}</span>
        <span className="o-stat__value">{v}</span>
        {meta && <span className="o-stat__meta">{meta}</span>}
      </>
    );
    return onClick ? (
      <button key={k} type="button" className="o-stat o-stat--link" onClick={onClick}>
        {body}
        <span className="o-visually-hidden">. Show in Search</span>
      </button>
    ) : (
      <div key={k} className="o-stat">{body}</div>
    );
  };
  const tag = (status: Status, word: string) => <StatusTag dot status={status} word={word} />;

  return (
    <section className="lg-view" id="view-dash" aria-labelledby="dash-title">
      <div className="lg-toolbar lg-toolbar--row">
        <h1 className="lg-view-title" id="dash-title" tabIndex={-1}>Overview</h1>
        <span className="lg-spacer" />
        <label className="o-visually-hidden" htmlFor="dash-range">Time range</label>
        <select id="dash-range" className="o-input lg-select" value={range} onChange={(e) => setRange(e.target.value)}>
          {RANGES.filter((r) => r.value).map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
        <button type="button" className="o-btn o-btn--secondary" id="dash-refresh" onClick={load}>Refresh</button>
      </div>

      <div className="lg-scroll lg-dash" id="dash">
        {failed && (
          <Notice status="critical" title="Couldn't load the overview." role="alert"
                  action={<button type="button" className="o-btn o-btn--secondary" onClick={load}>Try again</button>}>
            {failed}
          </Notice>
        )}

        <div className="o-stats" id="dash-tiles">
          {tile("Events", n(stats?.total), "in this range", () => onSearch("", range))}
          {tile("Errors", n(errCount), !loaded ? "" : errCount ? tag("critical", "needs a look") : tag("ok", "all clear"), () =>
            onSearch("level=(error,fatal)", range),
          )}
          {tile("Warnings", n(warnCount), loaded && warnCount ? tag("warning", "warn") : "", () => onSearch("level=warn", range))}
          {tile("Services", n(services.length), "reporting")}
          {tile(
            "Alerts firing",
            n(firingRules.length),
            loaded && (
              <>
                {firingStatus && tag(firingStatus, "firing")}
                {firingStatus ? " · " : ""}
                {rules.length} rules
              </>
            ),
          )}
        </div>

        <section className="o-card" aria-labelledby="dash-hist-title">
          <header className="o-card__header">
            <h2 className="o-card__title" id="dash-hist-title">Events over time</h2>
            <span className="o-caption">
              {hist.length ? `${fmtClock(hist[0].start)} – ${fmtClock(hist[hist.length - 1].start)}` : ""}
            </span>
          </header>
          <div className="o-card__body">
            <Histogram
              size="lg"
              loaded={loaded}
              buckets={hist}
              period={rangePeriod(range)}
              hint="Drag to search a time range"
              onSelect={(from, to) => onSearch(`from=${from.toISOString()} to=${to.toISOString()}`, range)}
            />
          </div>
        </section>

        <div className="lg-dash-grid">
          <section className="o-card" aria-labelledby="dash-svc-title">
            <header className="o-card__header">
              <h2 className="o-card__title" id="dash-svc-title">Busiest services</h2>
              <span className="o-caption">Choose one to search it</span>
            </header>
            <div className="o-card__body">
              <ul className="lg-barlist" id="dash-services">
                {loaded && services.length === 0 && <li className="o-caption">No events in this range.</li>}
                {services.slice(0, 8).map((f) => (
                  <li key={f.value}>
                    <button type="button" className="lg-barlist__row" onClick={() => onSearch(`service=${f.value}`, range)}>
                      <span className="lg-barlist__top">
                        <span className="lg-barlist__name">{f.value || "—"}</span>
                        <span className="lg-barlist__count">{fmtNum(f.count)}</span>
                      </span>
                      <span className="lg-barlist__track" aria-hidden="true">
                        <span className="lg-barlist__bar" style={{ width: `${Math.round((f.count / maxSvc) * 100)}%` }} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="o-card" aria-labelledby="dash-rules-title">
            <header className="o-card__header"><h2 className="o-card__title" id="dash-rules-title">Alert rules</h2></header>
            <div className="o-card__body">
              {rules.length === 0 ? (
                <p className="o-caption" id="dash-alerts">{loaded ? "No alert rules yet." : ""}</p>
              ) : (
                <ul className="lg-list" id="dash-alerts">
                  {rules.slice(0, 8).map((r) => (
                    <li key={r.id} className="lg-list__item">
                      <span className="lg-list__lead">
                        <StatusTag dot status={ruleStatus(r.state, r.severity)} word={r.state ?? "unknown"} />
                      </span>
                      <span className="lg-list__main">
                        <span className="lg-list__name">{r.name}</span>
                        <span className="lg-list__code">{r.query}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>

        <section className="o-card" aria-labelledby="dash-err-title">
          <header className="o-card__header">
            <h2 className="o-card__title" id="dash-err-title">Recent errors</h2>
            <span className="o-caption">Choose one to search its service</span>
          </header>
          <div className="o-card__body">
            {errors.length === 0 ? (
              <p className="o-caption" id="dash-errors">{loaded ? "No errors in this range." : ""}</p>
            ) : (
              <ul className="lg-list" id="dash-errors">
                {errors.map((e) => {
                  const lvl = (e.level ?? "info").toLowerCase();
                  return (
                    <li key={e.id} className="lg-list__item">
                      <span className="lg-list__ts">{fmtTime(e.timestamp).slice(0, 8)}</span>
                      <span className="lg-list__lead"><StatusTag dot status={levelStatus(lvl)} word={lvl} /></span>
                      <button
                        type="button"
                        className="lg-list__link"
                        title={e.message}
                        onClick={() => onSearch(`level=(error,fatal) service=${e.service ?? ""}`, range)}
                      >
                        {e.service || "—"} · {e.message || e.raw || ""}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>
    </section>
  );
}
