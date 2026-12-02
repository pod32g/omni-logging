// The one place this app reads Omni UI tokens for a canvas chart
// (omni-ui docs/components/chart-theme.md, "Omni UI React: useChartTheme()").
// uPlot resolves colours when a chart is built, so the chart is rebuilt
// whenever the resolved tokens can change: a data-theme/tint/profile change
// on <html>, or the system colour scheme. In the operator profile the theme
// is locked dark, so in practice this reads once.

import { useEffect, useState } from "react";

export interface ChartTheme {
  /** color.series.1 … 8, in order. */
  series: string[];
  grid: string;
  axis: string;
  cursor: string;
  selection: string;
  font: string;
  /** Changes whenever the values above may have changed; use it as a rebuild key. */
  key: number;
}

function read(key: number): ChartTheme {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(`--omni-${name}`).trim();
  return {
    series: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => v(`color-series-${i}`)),
    grid: v("color-border-subtle"),
    axis: v("color-text-secondary"),
    cursor: v("color-text-primary"),
    selection: v("color-bg-selected"),
    font: `${v("type-data") || "11.5px"} ${v("font-family-mono") || "monospace"}`,
    key,
  };
}

export function useChartTheme(): ChartTheme {
  const [theme, setTheme] = useState(() => read(0));
  useEffect(() => {
    const bump = () => setTheme((t) => read(t.key + 1));
    const mo = new MutationObserver(bump);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-tint", "data-profile"] });
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", bump);
    return () => {
      mo.disconnect();
      mq.removeEventListener("change", bump);
    };
  }, []);
  return theme;
}
