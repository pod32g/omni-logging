// Thin local components over the Omni UI CSS classes (omni-ui 0.4.0 has no
// React wrappers). Each one renders the markup its spec gives and nothing
// more, so they can be replaced by shared wrappers when those exist.

import { type ReactNode } from "react";
import { GLYPH, type Status } from "../status";

/**
 * Status tag (status-tag.md): glyph + the product's word. `dot` is the light
 * variant used in dense operator rows (o-dot, 0.4.0): the glyph keeps the
 * colour and the word stays in the text colour. The glyph is decorative; the
 * word is the name.
 */
export function StatusTag({ status, word, dot }: { status: Status; word: string; dot?: boolean }) {
  const mod = status === "neutral" ? "" : ` ${dot ? "o-dot" : "o-tag"}--${status}`;
  if (dot) {
    return (
      <span className={`o-dot${mod}`}>
        <span className="o-dot__glyph" aria-hidden="true">{GLYPH[status]}</span>
        {word}
      </span>
    );
  }
  return (
    <span className={`o-tag${mod}`}>
      <span className="o-tag__glyph" aria-hidden="true">{GLYPH[status]}</span>
      {word}
    </span>
  );
}

/** Inline notice (notice-toast.md): glyph, message, optional title and action. */
export function Notice({
  status,
  title,
  children,
  action,
  page,
  inline,
  id,
  role,
}: {
  status: Status;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  page?: boolean;
  /** Next to its cause, in a form or card (o-notice--inline, 0.4.0). */
  inline?: boolean;
  id?: string;
  role?: "status" | "alert";
}) {
  return (
    <div className={`o-notice o-notice--${status}${page ? " o-notice--page" : ""}${inline ? " o-notice--inline" : ""}`} id={id} role={role}>
      <span className="o-notice__glyph" aria-hidden="true">{GLYPH[status]}</span>
      <div className="o-notice__content">
        {title && <p className="o-notice__title">{title}</p>}
        {children && <div className="o-notice__message">{children}</div>}
      </div>
      {action}
    </div>
  );
}

/**
 * Confirm dialog (dialog.md, variant `confirm`): names the object and the
 * consequence, Cancel then the destructive action.
 *
 * Opening and closing is left to omni-ui.js: a trigger anywhere carries
 * `data-o-dialog={id}`, Cancel carries `data-o-close`. React only fills the
 * text and runs `onConfirm`.
 */
export function ConfirmDialog({
  id,
  title,
  body,
  confirmLabel,
  onConfirm,
}: {
  id: string;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
}) {
  return (
    <dialog className="o-dialog" id={id} role="alertdialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-body`}>
      <h2 className="o-dialog__header" id={`${id}-title`}>{title}</h2>
      <div className="o-dialog__body" id={`${id}-body`}>{body}</div>
      <div className="o-dialog__footer">
        <button type="button" className="o-btn o-btn--secondary" data-o-close="cancel">Cancel</button>
        <button type="button" className="o-btn o-btn--destructive" data-o-close="confirm" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}

/**
 * A trigger for a ConfirmDialog. omni-ui.js marks triggers at load and, since
 * 0.4.0, a trigger rendered later when it is focused or clicked. React still
 * renders the ARIA itself, so a screen reader browsing the list before focus
 * reaches a row already hears "pop-up". omni-ui.js then flips aria-expanded on
 * open and close; React never rewrites it, because the prop never changes.
 */
export function dialogTrigger(id: string) {
  return { "data-o-dialog": id, "aria-haspopup": "dialog" as const, "aria-expanded": false };
}
