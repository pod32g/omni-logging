import { useCallback, useEffect, useRef, useState } from "react";
import type { AlertRule, Channel } from "../types";
import { apiGet, apiSend, Unauthorized } from "../api";
import { fmtDuration } from "../format";
import { ruleStatus, type Status } from "../status";
import { ConfirmDialog, Notice, StatusTag, dialogTrigger } from "../components/omni";

/** A result line shown under a form, as an inline notice in its status region. */
type Msg = { status: Status; text: string } | null;

const OPS: Record<string, string> = { gt: ">", gte: "≥", lt: "<", lte: "≤", eq: "=", ne: "≠" };

const BLANK: AlertRule = {
  id: "", name: "", query: "level=error", window_seconds: 300, interval_seconds: 60,
  condition: { op: "gt", value: 10 }, severity: "warning", channels: [], enabled: true,
};

interface Props {
  active: boolean;
  onUnauthorized: () => void;
}

export function Alerts({ active, onUnauthorized }: Props) {
  const [rules, setRules] = useState<AlertRule[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [editing, setEditing] = useState<AlertRule | null>(null);
  const [editorMsg, setEditorMsg] = useState("");
  const [dryRun, setDryRun] = useState("");
  const [chanMsg, setChanMsg] = useState<Msg>(null);
  const [pendingRule, setPendingRule] = useState<AlertRule | null>(null);
  const [pendingChan, setPendingChan] = useState<Channel | null>(null);
  const newRuleRef = useRef<HTMLButtonElement>(null);
  const chanTitleRef = useRef<HTMLHeadingElement>(null);
  const [chan, setChan] = useState({ name: "", type: "webhook", url: "", token: "" });

  const load = useCallback(async () => {
    try {
      const [r, c] = await Promise.all([
        apiGet<{ rules: AlertRule[] | null }>("/api/v1/alerts"),
        apiGet<{ channels: Channel[] | null }>("/api/v1/alerts/channels"),
      ]);
      setRules(r.rules ?? []);
      setChannels(c.channels ?? []);
    } catch (e) {
      if (e instanceof Unauthorized) onUnauthorized();
      else console.error(e);
    }
  }, [onUnauthorized]);

  useEffect(() => { if (active) load(); }, [active, load]);

  async function saveRule() {
    if (!editing) return;
    const method = editing.id ? "PUT" : "POST";
    const path = editing.id ? `/api/v1/alerts/${editing.id}` : "/api/v1/alerts";
    try {
      const res = await apiSend(method, path, editing);
      if (!res.ok) {
        // The server validates the query too, so a bad expression surfaces here
        // rather than failing silently on every interval.
        setEditorMsg((await res.text()).trim());
        return;
      }
      setEditing(null);
      setEditorMsg("");
      setDryRun("");
      load();
    } catch (e) {
      if (!(e instanceof Unauthorized)) setEditorMsg((e as Error).message);
    }
  }

  async function testRule() {
    if (!editing?.id) { setEditorMsg("Save the rule before testing it."); return; }
    try {
      const res = await apiSend("POST", `/api/v1/alerts/${editing.id}/test`);
      setDryRun(JSON.stringify(await res.json(), null, 2));
    } catch (e) {
      if (!(e instanceof Unauthorized)) setEditorMsg((e as Error).message);
    }
  }

  async function addChannel() {
    const body: Record<string, string> = { name: chan.name.trim(), type: chan.type, url: chan.url.trim() };
    if (chan.token.trim()) body.token = chan.token.trim();
    try {
      const res = await apiSend("POST", "/api/v1/alerts/channels", body);
      if (!res.ok) { setChanMsg({ status: "critical", text: (await res.text()).trim() }); return; }
      setChan({ name: "", type: chan.type, url: "", token: "" });
      setChanMsg({ status: "ok", text: "Added." });
      load();
    } catch (e) {
      if (!(e instanceof Unauthorized)) setChanMsg({ status: "critical", text: (e as Error).message });
    }
  }

  async function testChannel(c: Channel) {
    setChanMsg({ status: "neutral", text: "Sending…" });
    try {
      const res = await apiSend("POST", `/api/v1/alerts/channels/${c.id}/test`);
      const body = (await res.json()) as { ok: boolean; error?: string };
      setChanMsg(body.ok ? { status: "ok", text: `Delivered to ${c.name}.` } : { status: "critical", text: `Failed: ${body.error}` });
    } catch (e) {
      if (!(e instanceof Unauthorized)) setChanMsg({ status: "critical", text: (e as Error).message });
    }
  }

  // A confirmed delete removes the row whose button opened the dialog, so the
  // focus omni-ui.js returned to that button is lost with it. Once the lists
  // have re-rendered without the row (an effect, so after React's commit),
  // put focus on something that still exists.
  const justDeleted = useRef<"rule" | "chan" | null>(null);
  useEffect(() => {
    const which = justDeleted.current;
    if (!which) return;
    justDeleted.current = null;
    const a = document.activeElement;
    if (!a || a === document.body || !a.isConnected) (which === "rule" ? newRuleRef.current : chanTitleRef.current)?.focus();
  }, [rules, channels]);

  async function deleteRule(r: AlertRule) {
    try {
      await apiSend("DELETE", `/api/v1/alerts/${r.id}`);
      if (editing?.id === r.id) setEditing(null);
      justDeleted.current = "rule";
      await load();
    } catch (e) {
      if (e instanceof Unauthorized) onUnauthorized();
    }
  }

  async function deleteChannel(c: Channel) {
    try {
      await apiSend("DELETE", `/api/v1/alerts/channels/${c.id}`);
      justDeleted.current = "chan";
      await load();
    } catch (e) {
      if (e instanceof Unauthorized) onUnauthorized();
    }
  }

  const isNotify = chan.type === "omni-notify";
  const set = (patch: Partial<AlertRule>) => setEditing((r) => (r ? { ...r, ...patch } : r));


  return (
    <section className="lg-view" id="view-alerts" aria-labelledby="alerts-title">
      <h1 className="o-visually-hidden" id="alerts-title" tabIndex={-1}>Alerts</h1>
      <div className="lg-scroll lg-columns">
        <div className="lg-column">
          <section className="o-card" aria-labelledby="al-rules-title">
            <header className="o-card__header"><h2 className="o-card__title" id="al-rules-title">Alert rules</h2></header>
            <div className="o-card__body">
              <p className="lg-hint">
                A rule is a query, a window and a threshold. Any search works, including an aggregation
                like <code>level=error | stats count by service</code>. Notifications are sent when a
                rule changes state, not on every check.
              </p>
              {rules.length === 0 ? (
                <p className="o-caption" id="al-rules">No alert rules yet.</p>
              ) : (
                <ul className="lg-list" id="al-rules">
                  {rules.map((r) => (
                    <li key={r.id} className="lg-list__item lg-list__item--top">
                      <span className="lg-list__lead">
                        <StatusTag dot status={ruleStatus(r.state, r.severity)} word={r.state ?? "unknown"} />
                      </span>
                      <div className="lg-list__main">
                        <span className="lg-list__name">
                          {r.name}
                          {!r.enabled && <span className="o-attr">disabled</span>}
                        </span>
                        <span className="lg-list__code">{r.query}</span>
                        <span className="lg-list__meta">
                          {OPS[r.condition.op]} {r.condition.value} · window {fmtDuration(r.window_seconds)} ·
                          every {fmtDuration(r.interval_seconds)} · {r.severity ?? "warning"} · last {r.last_value ?? 0}
                        </span>
                        {r.last_error && <span className="o-field__error lg-list__error">{r.last_error}</span>}
                      </div>
                      <div className="lg-list__actions">
                        <button
                          type="button"
                          className="o-btn o-btn--quiet lg-btn-sm"
                          onClick={() => { setEditing(r); setDryRun(""); setEditorMsg(""); }}
                        >
                          Edit<span className="o-visually-hidden"> {r.name}</span>
                        </button>
                        <button
                          type="button"
                          className="o-btn o-btn--quiet lg-btn-sm"
                          {...dialogTrigger("al-confirm-rule")}
                          onClick={() => setPendingRule(r)}
                        >
                          Delete<span className="o-visually-hidden"> {r.name}</span>
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <div className="lg-actions">
                <button
                  type="button"
                  className="o-btn o-btn--secondary"
                  id="al-new"
                  ref={newRuleRef}
                  onClick={() => { setEditing({ ...BLANK }); setDryRun(""); setEditorMsg(""); }}
                >
                  New rule
                </button>
              </div>
            </div>
          </section>

          {editing && (
            <section className="o-card" id="al-editor" aria-labelledby="al-editor-title">
              <header className="o-card__header"><h2 className="o-card__title" id="al-editor-title">{editing.id ? "Edit rule" : "New rule"}</h2></header>
              <div className="o-card__body">
                <form
                  className="lg-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveRule();
                  }}
                >
                  <div className="o-field">
                    <label className="o-field__label" htmlFor="al-name">Name</label>
                    <input id="al-name" className="o-input" value={editing.name} onChange={(e) => set({ name: e.target.value })} placeholder="error spike" />
                  </div>
                  <div className="o-field">
                    <label className="o-field__label" htmlFor="al-query">Query</label>
                    <input id="al-query" className="o-input lg-mono" value={editing.query} onChange={(e) => set({ query: e.target.value })} />
                  </div>
                  <div className="o-field">
                    <label className="o-field__label" htmlFor="al-window">Window (seconds)</label>
                    <input id="al-window" className="o-input" type="number" min={10} value={editing.window_seconds} aria-describedby="al-window-help"
                           onChange={(e) => set({ window_seconds: parseInt(e.target.value, 10) || 0 })} />
                    <span className="o-field__help" id="al-window-help">How far back each check looks.</span>
                  </div>
                  <div className="o-field">
                    <label className="o-field__label" htmlFor="al-interval">Interval (seconds)</label>
                    <input id="al-interval" className="o-input" type="number" min={10} value={editing.interval_seconds} aria-describedby="al-interval-help"
                           onChange={(e) => set({ interval_seconds: parseInt(e.target.value, 10) || 0 })} />
                    <span className="o-field__help" id="al-interval-help">How often to check.</span>
                  </div>
                  <fieldset className="lg-fieldset">
                    <legend className="o-field__label">Fire when the value is</legend>
                    <div className="lg-cond">
                      <label className="o-visually-hidden" htmlFor="al-op">Comparison</label>
                      <select id="al-op" className="o-input lg-cond__op" value={editing.condition.op}
                              onChange={(e) => set({ condition: { ...editing.condition, op: e.target.value } })}>
                        {Object.entries(OPS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                      <label className="o-visually-hidden" htmlFor="al-value">Threshold</label>
                      <input id="al-value" className="o-input" type="number" step="any" value={editing.condition.value}
                             onChange={(e) => set({ condition: { ...editing.condition, value: parseFloat(e.target.value) || 0 } })} />
                    </div>
                  </fieldset>
                  <div className="o-field">
                    <label className="o-field__label" htmlFor="al-severity">Severity</label>
                    <select id="al-severity" className="o-input" value={editing.severity ?? "warning"} onChange={(e) => set({ severity: e.target.value })}>
                      {["critical", "error", "warning", "info", "debug"].map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                  <fieldset className="lg-fieldset">
                    <legend className="o-field__label">Notify these channels</legend>
                    <div className="lg-chips" id="al-channels">
                      {channels.length === 0 && <span className="o-caption">Add a channel to be notified.</span>}
                      {channels.map((c) => (
                        <button
                          type="button"
                          key={c.id}
                          className="o-btn o-btn--secondary lg-chip"
                          aria-pressed={editing.channels.includes(c.id)}
                          onClick={() =>
                            set({
                              channels: editing.channels.includes(c.id)
                                ? editing.channels.filter((x) => x !== c.id)
                                : [...editing.channels, c.id],
                            })
                          }
                        >
                          {c.name}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <label className="o-check">
                    <input id="al-enabled" type="checkbox" checked={editing.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
                    Enabled
                  </label>
                  {editorMsg && (
                    <Notice inline status="critical" id="al-editor-msg" role="alert">{editorMsg}</Notice>
                  )}
                  <div className="lg-actions">
                    <button type="submit" className="o-btn o-btn--primary" id="al-save">Save rule</button>
                    <button type="button" className="o-btn o-btn--secondary" id="al-dryrun" onClick={testRule}>Test now</button>
                    <button type="button" className="o-btn o-btn--secondary" id="al-cancel" onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                </form>
                {dryRun && <pre className="lg-code" id="al-dryrun-out" aria-label="Test result">{dryRun}</pre>}
              </div>
            </section>
          )}
        </div>

        <div className="lg-column">
          <section className="o-card" aria-labelledby="al-chan-title">
            <header className="o-card__header"><h2 className="o-card__title" id="al-chan-title" ref={chanTitleRef} tabIndex={-1}>Notification channels</h2></header>
            <div className="o-card__body">
              <p className="lg-hint">
                A <strong>webhook</strong> receives the full JSON payload; <strong>slack</strong> receives
                a rendered <code>{'{"text"}'}</code>; <strong>omni-notify</strong> posts an event to an{" "}
                <a href="https://github.com/pod32g/omni-notify">Omni-Notify</a> server, which handles
                deduplication, routing and delivery to Discord/Telegram/SMTP. The server makes outbound
                requests to these URLs.
              </p>
              {channels.length > 0 && (
                <ul className="lg-list" id="al-chan-list">
                  {channels.map((c) => (
                    <li key={c.id} className="lg-list__item">
                      <span className="lg-list__lead"><span className="o-attr lg-mono">{c.type}</span></span>
                      <div className="lg-list__main">
                        <span className="lg-list__name">
                          {c.name}
                          {c.token && <span className="o-attr">authenticated</span>}
                        </span>
                        <span className="lg-list__code">{c.url}</span>
                      </div>
                      <div className="lg-list__actions">
                        <button type="button" className="o-btn o-btn--quiet lg-btn-sm" onClick={() => testChannel(c)}>
                          Test<span className="o-visually-hidden"> {c.name}</span>
                        </button>
                        <button
                          type="button"
                          className="o-btn o-btn--quiet lg-btn-sm"
                          {...dialogTrigger("al-confirm-chan")}
                          onClick={() => setPendingChan(c)}
                        >
                          Delete<span className="o-visually-hidden"> {c.name}</span>
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <form
                className="lg-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  addChannel();
                }}
              >
                <div className="o-field">
                  <label className="o-field__label" htmlFor="al-chan-name">Name</label>
                  <input id="al-chan-name" className="o-input" value={chan.name} onChange={(e) => setChan({ ...chan, name: e.target.value })} placeholder="ops" />
                </div>
                <div className="o-field">
                  <label className="o-field__label" htmlFor="al-chan-type">Type</label>
                  <select id="al-chan-type" className="o-input" value={chan.type} onChange={(e) => setChan({ ...chan, type: e.target.value })}>
                    <option value="webhook">webhook</option>
                    <option value="slack">slack</option>
                    <option value="omni-notify">omni-notify</option>
                  </select>
                </div>
                <div className="o-field">
                  <label className="o-field__label" htmlFor="al-chan-url">URL</label>
                  <input
                    id="al-chan-url" className="o-input lg-mono" value={chan.url}
                    onChange={(e) => setChan({ ...chan, url: e.target.value })}
                    placeholder={isNotify ? "http://omni-notify:8088" : "https://hooks.slack.com/services/..."}
                  />
                </div>
                <div className="o-field" id="al-chan-token-row">
                  <label className="o-field__label" htmlFor="al-chan-token">Token</label>
                  <input
                    id="al-chan-token" type="password" className="o-input lg-mono" value={chan.token} autoComplete="off"
                    onChange={(e) => setChan({ ...chan, token: e.target.value })}
                    placeholder={isNotify ? "OMNI_NOTIFY_API_TOKEN (required)" : "bearer token (optional)"}
                    aria-describedby={isNotify ? "al-chan-token-hint" : undefined}
                  />
                  {isNotify && (
                    <span className="o-field__help" id="al-chan-token-hint">
                      Sent as <code>Authorization: Bearer</code>. Omni-Notify requires one — its{" "}
                      <code>OMNI_NOTIFY_API_TOKEN</code>. Stored server-side and never read back.
                    </span>
                  )}
                </div>
                <div className="lg-actions">
                  <button type="submit" className="o-btn o-btn--primary" id="al-chan-add">Add channel</button>
                </div>
                <div id="al-chan-msg" role="status">
                  {chanMsg && <Notice inline status={chanMsg.status}>{chanMsg.text}</Notice>}
                </div>
              </form>
            </div>
          </section>
        </div>
      </div>

      <ConfirmDialog
        id="al-confirm-rule"
        title={`Delete the rule “${pendingRule?.name ?? ""}”?`}
        body="It will no longer be checked or send notifications. This can't be undone."
        confirmLabel="Delete rule"
        onConfirm={() => pendingRule && deleteRule(pendingRule)}
      />
      <ConfirmDialog
        id="al-confirm-chan"
        title={`Delete the channel “${pendingChan?.name ?? ""}”?`}
        body="No rule will notify it any more. This can't be undone."
        confirmLabel="Delete channel"
        onConfirm={() => pendingChan && deleteChannel(pendingChan)}
      />
    </section>
  );
}
