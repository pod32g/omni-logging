import { useCallback, useEffect, useState } from "react";
import type { ServerConfig, ServerStatus } from "../types";
import { apiGet, apiSend, getToken, setToken, Unauthorized } from "../api";
import { fmtNum } from "../format";
import { Notice } from "../components/omni";

const isApple = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

const KEYS_HELP: [string, string, boolean][] = [
  [isApple ? "⌘K" : "Ctrl K", "Command palette", false],
  ["/", "Focus the search box", true],
  ["j / k", "Move down / up the results", true],
  ["enter", "Expand the selected event", true],
  ["g then o s t a c", "Go to overview, search, tail, alerts, settings", true],
  ["esc", "Close the palette, or leave a field", false],
];

interface Props {
  active: boolean;
  singleKeys: boolean;
  onSingleKeys: (on: boolean) => void;
  onUnauthorized: () => void;
}

export function Settings({ active, singleKeys, onSingleKeys, onUnauthorized }: Props) {
  const [cfg, setCfg] = useState<ServerConfig>({});
  const [keys, setKeys] = useState<string[]>([]);
  const [newKey, setNewKey] = useState("");
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [msg, setMsg] = useState("");
  const [msgOk, setMsgOk] = useState(true);
  const [tokenSaved, setTokenSaved] = useState(false);
  const [adminToken, setAdminToken] = useState(getToken());

  const load = useCallback(async () => {
    setAdminToken(getToken());
    try {
      const c = await apiGet<ServerConfig>("/api/v1/config");
      setCfg(c);
      setKeys(c.ingest_keys ?? []);
    } catch (e) {
      if (e instanceof Unauthorized) onUnauthorized();
      else console.error(e);
    }
    try {
      // Counters come from /api/v1/status, not the liveness probe: /healthz
      // deliberately reports nothing but {"status":"ok"} so an unauthenticated
      // caller cannot read traffic volumes off it.
      setStatus(await apiGet<ServerStatus>("/api/v1/status"));
    } catch {
      /* status is best-effort */
    }
  }, [onUnauthorized]);

  useEffect(() => { if (active) load(); }, [active, load]);

  async function save() {
    try {
      const res = await apiSend("PUT", "/api/v1/config", { ...cfg, ingest_keys: keys });
      if (!res.ok) {
        setMsg("Error: " + (await res.text()).trim());
        setMsgOk(false);
        return;
      }
      const saved = (await res.json()) as ServerConfig;
      setCfg(saved);
      setKeys(saved.ingest_keys ?? []);
      setMsg("Saved.");
      setMsgOk(true);
    } catch (e) {
      if (!(e instanceof Unauthorized)) { setMsg("Error: " + (e as Error).message); setMsgOk(false); }
    }
  }

  const num = (k: keyof ServerConfig, label: string, step?: string) => (
    <div className="o-field">
      <label className="o-field__label" htmlFor={`cfg-${k}`}>{label}</label>
      <input
        id={`cfg-${k}`} className="o-input" type="number" min={0} step={step}
        value={(cfg[k] as number) ?? 0}
        onChange={(e) =>
          setCfg({ ...cfg, [k]: step ? parseFloat(e.target.value) || 0 : parseInt(e.target.value, 10) || 0 })
        }
      />
    </div>
  );

  const addKey = () => {
    if (newKey.trim() && !keys.includes(newKey.trim())) {
      setKeys([...keys, newKey.trim()]);
      setMsg("");
    }
    setNewKey("");
  };

  return (
    <section className="lg-view" id="view-settings" aria-labelledby="settings-title">
      <h1 className="o-visually-hidden" id="settings-title" tabIndex={-1}>Settings</h1>
      <div className="lg-scroll lg-columns">
        <div className="lg-column">
          <section className="o-card" aria-labelledby="cfg-title">
            <header className="o-card__header"><h2 className="o-card__title" id="cfg-title">Server configuration</h2></header>
            <div className="o-card__body">
              <p className="lg-hint">Changes apply live and persist across restarts.</p>
              <form
                className="lg-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  save();
                }}
                onChange={() => setMsg("")}
              >
                {num("retention_days", "Retention (days, 0 = keep forever)")}
                {num("rate_limit_per_sec", "Rate limit (requests/sec per key, 0 = off)", "any")}
                {num("rate_burst", "Rate burst")}
                {num("daily_quota_events", "Daily event quota per key (0 = off)")}
                {num("daily_quota_bytes", "Daily byte quota per key (0 = off)")}
                <div className="o-field">
                  <label className="o-field__label" htmlFor="cfg-loglevel">Log level</label>
                  <select id="cfg-loglevel" className="o-input" value={cfg.log_level ?? "info"} onChange={(e) => setCfg({ ...cfg, log_level: e.target.value })}>
                    {["debug", "info", "warn", "error"].map((l) => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>
                <fieldset className="lg-fieldset">
                  <legend className="o-field__label">Ingest keys</legend>
                  <div className="lg-chips" id="cfg-keys">
                    {keys.length === 0 && <span className="o-caption">No ingest keys — ingestion is open (dev mode).</span>}
                    {keys.map((k, i) => (
                      <span key={k} className="lg-keychip">
                        <code>{k}</code>
                        <button
                          type="button"
                          className="o-btn o-btn--quiet o-btn--icon lg-keychip__remove"
                          onClick={() => { setKeys(keys.filter((_, j) => j !== i)); setMsg(""); }}
                        >
                          <span aria-hidden="true">×</span>
                          <span className="o-visually-hidden">Remove key {k}</span>
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="lg-inline-form">
                    <label className="o-visually-hidden" htmlFor="cfg-key-new">New ingest key</label>
                    <input
                      id="cfg-key-new" className="o-input" value={newKey} placeholder="add an ingest key"
                      onChange={(e) => setNewKey(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addKey();
                        }
                      }}
                    />
                    <button type="button" className="o-btn o-btn--secondary" id="cfg-key-add" onClick={addKey}>Add</button>
                  </div>
                </fieldset>
                <div className="lg-actions">
                  <button type="submit" className="o-btn o-btn--primary" id="cfg-save">Save changes</button>
                </div>
                <div id="cfg-msg" role="status">
                  {msg && <Notice inline status={msgOk ? "ok" : "critical"}>{msg}</Notice>}
                </div>
              </form>
            </div>
          </section>
        </div>

        <div className="lg-column">
          <section className="o-card" aria-labelledby="conn-title">
            <header className="o-card__header"><h2 className="o-card__title" id="conn-title">Connection</h2></header>
            <div className="o-card__body">
              <p className="lg-hint">
                The admin token is stored in your browser to authenticate this UI — it is not a server
                setting and cannot be changed here.
              </p>
              <form
                className="lg-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  setToken(adminToken.trim());
                  setTokenSaved(true);
                  load();
                }}
              >
                <div className="o-field">
                  <label className="o-field__label" htmlFor="cfg-admintoken">Admin token</label>
                  <input id="cfg-admintoken" className="o-input" type="password" value={adminToken} placeholder="admin token" autoComplete="off"
                         onChange={(e) => { setAdminToken(e.target.value); setTokenSaved(false); }} />
                </div>
                <div className="lg-actions">
                  <button type="submit" className="o-btn o-btn--secondary" id="cfg-token-save">Save token</button>
                </div>
                <div role="status">{tokenSaved && <Notice inline status="ok">Token saved in this browser.</Notice>}</div>
              </form>
            </div>
          </section>

          <section className="o-card" aria-labelledby="keys-title">
            <header className="o-card__header"><h2 className="o-card__title" id="keys-title">Keyboard</h2></header>
            <div className="o-card__body">
              <div className="o-check">
                <input type="checkbox" id="cfg-single-keys" checked={singleKeys} onChange={(e) => onSingleKeys(e.target.checked)} aria-describedby="cfg-single-keys-help" />
                <div className="o-check__text">
                  <label htmlFor="cfg-single-keys">Single-key shortcuts</label>
                  <p className="o-check__hint" id="cfg-single-keys-help">
                    Turn these off if you use speech input, so dictated words can't trigger them. {isApple ? "⌘K" : "Ctrl K"} always works.
                  </p>
                </div>
              </div>
              <dl className="o-kv lg-keys">
                {KEYS_HELP.map(([k, d, single]) => (
                  <div key={k} className={single && !singleKeys ? "lg-keys__off" : undefined}>
                    <dt><span className="o-kbd">{k}</span></dt>
                    <dd>{d}{single && !singleKeys ? " (off)" : ""}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          <section className="o-card" aria-labelledby="status-title">
            <header className="o-card__header"><h2 className="o-card__title" id="status-title">Server status</h2></header>
            <div className="o-card__body">
              {!status ? (
                <p className="o-caption" id="cfg-status">Loading…</p>
              ) : (
                <div className="o-table-wrap" id="cfg-status">
                  <table className="o-table o-table--kv">
                    <tbody>
                      <tr><th scope="row">Version</th><td className="o-table__num">{status.version ?? "—"}</td></tr>
                      <tr><th scope="row">Subscribers</th><td className="o-table__num">{status.subscribers ?? 0}</td></tr>
                      {status.ingest &&
                        Object.entries(status.ingest).map(([k, v]) => (
                          <tr key={k}>
                            <th scope="row">{k[0].toUpperCase() + k.slice(1)}</th>
                            <td className="o-table__num">{fmtNum(v)}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="lg-links">
                <a href="/docs" target="_blank" rel="noopener">API docs</a> ·{" "}
                <a href="/metrics" target="_blank" rel="noopener">Metrics</a> ·{" "}
                <a href="/openapi.json" target="_blank" rel="noopener">OpenAPI</a>
              </p>
            </div>
          </section>
        </div>
      </div>
    </section>
  );
}
