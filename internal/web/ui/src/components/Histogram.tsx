import { useEffect, useId, useRef, useState } from "react";
import uPlot from "uplot";
import type { Bucket } from "../types";
import { fillBuckets } from "../query";
import { fmtClock, fmtNum } from "../format";
import { useChartTheme } from "../chartTheme";

interface Props {
  buckets: Bucket[];
  /** Says what the chart covers, for its one-sentence summary ("over the last hour"). */
  period: string;
  /** Called with the dragged window. Omit to make the chart read-only. */
  onSelect?: (from: Date, to: Date) => void;
  onHover?: (text: string) => void;
  /** A short hint shown under the chart, next to "Show data". */
  hint?: string;
  size?: "sm" | "lg";
  /** False until the data has loaded once, so a failed or pending request never reads as "no data". */
  loaded?: boolean;
}

/**
 * Events over time, drawn by uPlot (omni-ui docs/components/chart-theme.md).
 *
 * One categorical series, so it takes color.series.1: the bars count events,
 * they do not say how anything is (that would be a status colour, ADR 0004).
 * The canvas is hidden from assistive tech; the <figure> carries a one-sentence
 * summary and "Show data" swaps in the numbers as a table.
 *
 * uPlot owns the scale, so a bar can no longer be sized in units its container
 * does not know about — the hand-rolled version computed pixel heights that had
 * to be kept in step with a height in the stylesheet, and when the two drifted
 * the bars painted over the panel header.
 */
export function Histogram({ buckets, period, onSelect, onHover, hint, size = "sm", loaded = true }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<uPlot | null>(null);
  const dataRef = useRef<uPlot.AlignedData>([[], []]);
  const [showData, setShowData] = useState(false);
  const dataId = useId();
  const chart = useChartTheme();
  // Held in refs so rebuilding the chart on a theme change does not need to
  // re-run whenever a parent re-renders with a new callback identity.
  const selectRef = useRef(onSelect);
  const hoverRef = useRef(onHover);
  selectRef.current = onSelect;
  hoverRef.current = onHover;

  const filled = fillBuckets(buckets ?? []);
  const xs = filled.map((b) => Math.floor(new Date(b.start).getTime() / 1000));
  const ys = filled.map((b) => b.count);
  dataRef.current = [xs, ys];
  const total = ys.reduce((a, b) => a + b, 0);
  const peakAt = ys.reduce((best, y, i) => (y > ys[best] ? i : best), 0);

  const summary = !loaded
    ? "Loading events over time."
    : total
      ? `${fmtNum(total)} events ${period}. Peak: ${fmtNum(ys[peakAt])} at ${fmtClock(filled[peakAt].start)}.`
      : `No events ${period}.`;

  // Build (and rebuild when the resolved tokens change): uPlot resolves colours
  // at construction, so a new palette means a new chart rather than restyling one.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const bar = chart.series[0] || "currentColor";

    const u = new uPlot(
      {
        width: host.clientWidth || 600,
        height: host.clientHeight || 52,
        padding: [4, 0, 0, 0],
        legend: { show: false },
        cursor: {
          // setScale:false selects without zooming: the range belongs in the
          // query, where it stays visible, editable and shareable.
          drag: { x: true, y: false, setScale: false },
          points: { show: false },
        },
        scales: { x: { time: true }, y: { range: (_u, _min, max) => [0, Math.max(1, max)] } },
        axes: [{ show: false }, { show: false }],
        series: [
          {},
          {
            paths: uPlot.paths.bars!({ size: [0.92, Infinity], align: 1 }),
            fill: bar,
            stroke: bar,
            width: 0,
            points: { show: false },
          },
        ],
        hooks: {
          setSelect: [
            (self) => {
              if (self.select.width <= 2) return;
              const a = self.posToVal(self.select.left, "x");
              const b = self.posToVal(self.select.left + self.select.width, "x");
              self.setSelect({ left: 0, width: 0, top: 0, height: 0 }, false);
              selectRef.current?.(new Date(a * 1000), new Date(b * 1000));
            },
          ],
          setCursor: [
            (self) => {
              const hover = hoverRef.current;
              if (!hover) return;
              const i = self.cursor.idx;
              const [cx, cy] = dataRef.current as [number[], number[]];
              if (i == null || cx[i] === undefined) {
                hover("");
                return;
              }
              hover(`${fmtClock(new Date(cx[i] * 1000).toISOString())} · ${fmtNum(cy[i] ?? 0)} events`);
            },
          ],
        },
      },
      dataRef.current,
      host,
    );
    plotRef.current = u;

    // uPlot needs an explicit pixel size, so it must be told when the container
    // changes — including when a hidden view becomes visible and first gets one.
    const ro = new ResizeObserver(() => {
      if (!host.clientWidth) return;
      u.setSize({ width: host.clientWidth, height: host.clientHeight });
    });
    ro.observe(host);

    return () => {
      ro.disconnect();
      u.destroy();
      plotRef.current = null;
    };
  }, [chart]);

  // Data updates are cheap; they do not rebuild the chart.
  useEffect(() => {
    const u = plotRef.current;
    const host = hostRef.current;
    if (!u || !host) return;
    u.setData(dataRef.current);
    if (host.clientWidth) {
      u.setSize({ width: host.clientWidth, height: host.clientHeight });
    }
  }, [buckets]);

  return (
    <figure className="lg-figure">
      <figcaption className="o-visually-hidden">{summary}</figcaption>
      <div className="lg-chart-area">
        <div className={`lg-chart lg-chart--${size}`} ref={hostRef} aria-hidden="true" />
        {loaded && !total && <p className="lg-chart-empty">No data in this period.</p>}
      </div>
      <div className="lg-chart-foot">
        <span className="o-caption">{hint}</span>
        <button
          type="button"
          className="o-btn o-btn--quiet o-btn--compact"
          aria-expanded={showData}
          aria-controls={dataId}
          onClick={() => setShowData((s) => !s)}
        >
          {showData ? "Hide data" : "Show data"}
        </button>
      </div>
      {showData && (
        <div className="o-table-wrap lg-chart-data" id={dataId} role="region" aria-label="Events over time, as a table" tabIndex={0}>
          <table className="o-table">
            <thead>
              <tr><th scope="col">Time</th><th scope="col" className="o-table__num">Events</th></tr>
            </thead>
            <tbody>
              {filled.map((b) => (
                <tr key={b.start}>
                  <td className="o-table__secondary">{fmtClock(b.start)}</td>
                  <td className="o-table__num">{fmtNum(b.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </figure>
  );
}
