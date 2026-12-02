// The one place this app reads Omni UI tokens for a canvas chart
// (omni-ui docs/components/chart-theme.md, "Omni UI React: useChartTheme()").
// uPlot resolves colours when a chart is built, so the chart is rebuilt when
// the theme changes. omni-ui.js (0.4.0) resolves tokens with omni.token() and
// announces a change with the omni:themechange event, so nothing here polls
// or watches attributes. In the operator profile the theme is locked dark and
// the event never fires; the chart reads its colours once.

import { useEffect, useState } from "react";

declare global {
  interface Window {
    omni?: { token?: (name: string, el?: Element) => string; version?: string };
  }
}

export interface ChartTheme {
  /** color.series.1 … 8, in order. */
  series: string[];
  /** Changes whenever the values above may have changed; use it as a rebuild key. */
  key: number;
}

/** A resolved --omni-* token, through omni-ui.js when it has loaded. */
export function token(name: string): string {
  const fromBundle = window.omni?.token?.(name);
  if (fromBundle !== undefined) return fromBundle;
  return getComputedStyle(document.documentElement).getPropertyValue(`--omni-${name}`).trim();
}

function read(key: number): ChartTheme {
  return { series: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => token(`color-series-${i}`)), key };
}

export function useChartTheme(): ChartTheme {
  const [theme, setTheme] = useState(() => read(0));
  useEffect(() => {
    const onChange = () => setTheme((t) => read(t.key + 1));
    document.addEventListener("omni:themechange", onChange);
    return () => document.removeEventListener("omni:themechange", onChange);
  }, []);
  return theme;
}
