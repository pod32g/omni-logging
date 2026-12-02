// Browser-side preferences. Like the admin token, they live in localStorage
// and are not server settings.

const SINGLE_KEYS = "omnilog_single_keys";

/**
 * Single-character shortcuts (/, g then a letter, j/k/Enter in results) are on
 * unless turned off: WCAG 2.1.4 asks that they can be, because a speech-input
 * user's dictation can fire them by accident.
 */
export function getSingleKeys(): boolean {
  try {
    return localStorage.getItem(SINGLE_KEYS) !== "off";
  } catch {
    return true;
  }
}

export function setSingleKeys(on: boolean) {
  try {
    localStorage.setItem(SINGLE_KEYS, on ? "on" : "off");
  } catch {
    /* private browsing; the choice lasts for this page only */
  }
}
