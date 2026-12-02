// The one place this app reads Omni UI tokens for a canvas chart
// (omni-ui docs/components/chart-theme.md, "Omni UI React: useChartTheme()").
// uPlot resolves colours when a chart is built, so the chart is rebuilt when
// its colours change. omni-ui.js resolves tokens with omni.token() and
// announces a change with the omni:themechange event (0.4.0), so nothing here
// polls or watches attributes.
//
// The event fires when the theme choice or the resolved theme changes, or when
// data-profile or data-scale does (0.5.0, segmented-control.md). A choice that
// keeps the same resolved theme ("system" to "dark" on a dark OS) changes no
// colour, so the hook re-reads the series and rebuilds only when one differs.
// In the operator profile the theme is locked dark and the series never change.

import { useEffect, useState } from "react";

declare global {
  interface Window {
    omni?: {
      token?: (name: string, el?: Element) => string;
      getTheme?: () => { theme: "light" | "dark"; choice: "light" | "dark" | "system" };
      seriesFor?: (tint?: string | { statusMarks?: boolean; el?: Element }, opts?: { statusMarks?: boolean; el?: Element }) => number[];
      version?: string;
    };
  }
}

export interface ChartTheme {
  /** color.series.1 … 8, in order. */
  series: string[];
  /** Changes whenever the values above change; use it as a rebuild key. */
  key: number;
}

/** A resolved --omni-* token, through omni-ui.js when it has loaded. */
export function token(name: string): string {
  const fromBundle = window.omni?.token?.(name);
  if (fromBundle !== undefined) return fromBundle;
  return getComputedStyle(document.documentElement).getPropertyValue(`--omni-${name}`).trim();
}

const readSeries = () => [1, 2, 3, 4, 5, 6, 7, 8].map((i) => token(`color-series-${i}`));

export function useChartTheme(): ChartTheme {
  const [theme, setTheme] = useState<ChartTheme>(() => ({ series: readSeries(), key: 0 }));
  useEffect(() => {
    const onChange = () =>
      setTheme((t) => {
        const series = readSeries();
        return series.join() === t.series.join() ? t : { series, key: t.key + 1 };
      });
    document.addEventListener("omni:themechange", onChange);
    return () => document.removeEventListener("omni:themechange", onChange);
  }, []);
  return theme;
}
