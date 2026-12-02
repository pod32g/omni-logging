// The Omni UI status map for Omni-logging (omni-ui docs/components/status-tag.md,
// ADR 0004). Every status shows a glyph and the product's own word; colour
// comes from the category, never from the word. Red means ■ critical only.

export type Status = "critical" | "warning" | "ok" | "info" | "neutral";

export const GLYPH: Record<Status, string> = {
  critical: "■",
  warning: "▲",
  ok: "●",
  info: "◆",
  neutral: "○",
};

/**
 * Log levels. The server folds every spelling into fatal/error/warn/info/debug;
 * trace is listed for clients that send it raw. Anything else has no status.
 */
export function levelStatus(level: string | undefined): Status {
  switch ((level ?? "").toLowerCase()) {
    case "fatal":
    case "error":
      return "critical";
    case "warn":
    case "warning":
      return "warning";
    case "info":
      return "info";
    default:
      return "neutral"; // debug, trace, unknown
  }
}

/** An alert rule's own severity, as chosen in the rule editor. */
export function severityStatus(severity: string | undefined): Status {
  switch ((severity ?? "warning").toLowerCase()) {
    case "critical":
    case "error":
      return "critical";
    case "warning":
      return "warning";
    case "info":
      return "info";
    default:
      return "neutral"; // debug
  }
}

/**
 * A rule's state. A firing rule is as urgent as the severity it was given, so
 * "firing" on an info rule is ◆ info, not red; "ok" is ● ok; a rule that has
 * not been evaluated yet is ○ neutral.
 */
export function ruleStatus(state: string | undefined, severity: string | undefined): Status {
  if (state === "firing") return severityStatus(severity);
  if (state === "ok") return "ok";
  return "neutral";
}

const RANK: Record<Status, number> = { critical: 4, warning: 3, info: 2, ok: 1, neutral: 0 };

export function worst(statuses: Status[]): Status | undefined {
  return statuses.reduce<Status | undefined>((a, b) => (a === undefined || RANK[b] > RANK[a] ? b : a), undefined);
}
