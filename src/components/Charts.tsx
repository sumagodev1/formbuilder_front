import { BarList, PanelEmpty } from './console/widgets';

/* Small charts drawn with HTML/CSS from real numbers (no chart library). Each bar is labelled with its value. */
export interface Datum {
  label: string;
  count: number;
  value?: string | null;
}

/* Answers counted by value: a bar each, with its count and share; a bar opens the matching applications when it can. */
export function BarChart({ data, onPick, empty = 'No data yet', label = 'Answers by value' }: { data: Datum[]; onPick?: (d: Datum) => void; empty?: string; label?: string }) {
  if (!data.length) return <PanelEmpty icon="barChart" title={empty} />;
  const total = data.reduce((s, d) => s + d.count, 0);
  const share = (n: number) => `${total ? Math.round((n / total) * 100) : 0}%`;
  return (
    <BarList
      label={label}
      items={data.map((d, i) => ({
        key: `${d.value ?? d.label}-${i}`,
        label: d.label,
        value: d.count,
        extra: share(d.count),
        onClick: onPick ? () => onPick(d) : undefined,
        ariaLabel: `${d.label}: ${d.count} (${share(d.count)})${onPick ? ', open these applications' : ''}`,
        tip: [`${d.count.toLocaleString()} (${share(d.count)})`],
      }))}
    />
  );
}

const dayLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/* Submissions per day (last 30 days): a column a day under light gridlines, each with its date and count on hover. */
export function DailyBars({ data }: { data: { day: string; n: number }[] }) {
  const days: { day: string; n: number }[] = [];
  const byDay = new Map(data.map((d) => [d.day, Number(d.n)]));
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
    days.push({ day: d, n: byDay.get(d) ?? 0 });
  }
  const peak = Math.max(0, ...days.map((d) => d.n));
  /* A round top for the scale: 1, 2, 5, 10, 20… */
  const top = peak <= 1 ? 1 : [1, 2, 5].map((m) => m * 10 ** Math.floor(Math.log10(peak))).concat(10 ** Math.ceil(Math.log10(peak))).find((x) => x >= peak) ?? peak;
  const total = days.reduce((s, d) => s + d.n, 0);
  return (
    <div className="daily">
      <div className="daily-plot">
        <div className="daily-scale" aria-hidden="true">
          <span>{top}</span>
          <span>{top / 2 === Math.round(top / 2) ? top / 2 : ''}</span>
          <span>0</span>
        </div>
        <div className="daily-cols" role="img" aria-label={`${total} submissions in the last 30 days`}>
          {days.map((d, i) => (
            <span key={d.day} className={`daily-col${d.n ? '' : ' is-zero'}${i >= 23 ? ' is-late' : ''}`}>
              <span className="daily-bar" style={{ height: `${(d.n / top) * 100}%`, animationDelay: `${i * 14}ms` }} />
              <span className="daily-tip" style={{ bottom: `calc(${(d.n / top) * 100}% + 8px)` }}>
                <b>{d.n.toLocaleString()}</b> {dayLabel(d.day)}
              </span>
            </span>
          ))}
        </div>
      </div>
      <div className="daily-axis">
        <span>{dayLabel(days[0]!.day)}</span>
        <span>{dayLabel(days[15]!.day)}</span>
        <span>Today</span>
      </div>
      <p className="daily-total">
        <b>{total.toLocaleString()}</b> in 30 days
      </p>
    </div>
  );
}
