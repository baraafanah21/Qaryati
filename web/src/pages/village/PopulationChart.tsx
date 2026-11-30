import type { Schemas } from '../../api/client';
import { COUNT_TYPE } from '../../api/labels';
import { formatNumber, formatYear } from '../../lib/format';

type Record = Schemas['ProfilePopulation'];

const WIDTH = 640;
const HEIGHT = 260;
const PAD = { top: 34, bottom: 46, side: 40 };

/**
 * Population over time as a line chart, drawn by hand (one chart does not
 * justify a chart library). Time runs right to left, like the page. Census
 * counts are filled points, estimates and registers are hollow, and the
 * table under the chart carries the same numbers for screen readers.
 */
export function PopulationChart({ records }: { records: Record[] }) {
  const sorted = [...records].sort((a, b) => a.referenceYear - b.referenceYear);
  if (sorted.length === 0) return null;

  const years = sorted.map((r) => r.referenceYear);
  const minYear = Math.min(...years);
  const maxYear = Math.max(...years);
  const maxValue = Math.max(...sorted.map((r) => r.population)) || 1;
  const plotWidth = WIDTH - PAD.side * 2;
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;

  // Right to left: the earliest year sits on the right edge.
  const x = (year: number) =>
    maxYear === minYear
      ? WIDTH / 2
      : WIDTH - PAD.side - ((year - minYear) / (maxYear - minYear)) * plotWidth;
  const y = (value: number) => PAD.top + plotHeight - (value / maxValue) * plotHeight;

  const points = sorted.map((r) => ({ record: r, cx: x(r.referenceYear), cy: y(r.population) }));
  // With many records, label only a few evenly spaced points (always the first and last).
  const dense = points.length > 8;
  const step = Math.ceil(points.length / 6);
  const labelled = (i: number) =>
    !dense ||
    i === 0 ||
    i === points.length - 1 ||
    (i % step === 0 && points.length - 1 - i >= step / 2);
  const maxIndex = sorted.findIndex((r) => r.population === maxValue);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.cx},${p.cy}`).join(' ');
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const summary =
    first && last
      ? `السكان من ${formatYear(first.referenceYear)} إلى ${formatYear(last.referenceYear)}: من ${formatNumber(first.population)} إلى ${formatNumber(last.population)} نسمة، ${formatNumber(sorted.length)} سجلات.`
      : '';

  return (
    <figure className="pop-chart">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={summary}
        className="pop-chart__svg"
        preserveAspectRatio="xMidYMid meet"
      >
        <line
          className="pop-chart__axis"
          x1={PAD.side / 2}
          x2={WIDTH - PAD.side / 2}
          y1={PAD.top + plotHeight}
          y2={PAD.top + plotHeight}
        />
        {[0.5, 1].map((f) => (
          <line
            key={f}
            className="pop-chart__grid"
            x1={PAD.side / 2}
            x2={WIDTH - PAD.side / 2}
            y1={y(maxValue * f)}
            y2={y(maxValue * f)}
          />
        ))}
        {points.length > 1 && <path className="pop-chart__line" d={path} />}
        {points.map(({ record, cx, cy }, i) => (
          <g key={record.claimId}>
            <circle
              className={`pop-chart__point${record.countType === 'CENSUS' ? '' : ' pop-chart__point--hollow'}`}
              cx={cx}
              cy={cy}
              r={dense ? 4 : 6}
            />
            {(!dense || i === 0 || i === points.length - 1 || i === maxIndex) && (
              <text className="pop-chart__value" x={cx} y={cy - 12} textAnchor="middle">
                {formatNumber(record.population)}
              </text>
            )}
            {labelled(i) && (
              <text
                className="pop-chart__year"
                x={cx}
                y={PAD.top + plotHeight + 22}
                textAnchor="middle"
              >
                {formatYear(record.referenceYear)}
              </text>
            )}
            {!dense && (
              <text
                className="pop-chart__kind"
                x={cx}
                y={PAD.top + plotHeight + 40}
                textAnchor="middle"
              >
                {COUNT_TYPE[record.countType]}
              </text>
            )}
          </g>
        ))}
      </svg>
      <figcaption className="map-legend">
        <span className="map-legend__item">
          <span className="map-legend__swatch" aria-hidden="true" />
          تعداد
        </span>
        <span className="map-legend__item">
          <span className="map-legend__swatch map-legend__swatch--hollow" aria-hidden="true" />
          تقدير أو سجلات
        </span>
      </figcaption>
    </figure>
  );
}
