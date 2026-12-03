/* Small charts drawn with HTML/CSS from real numbers (no chart library). Each bar is labelled with its value. */
export interface Datum {
  label: string;
  count: number;
  value?: string | null;
}

export function BarChart({ data, onPick, empty = 'No data yet' }: { data: Datum[]; onPick?: (d: Datum) => void; empty?: string }) {
  if (!data.length) return <p className="muted small">{empty}</p>;
  const max = Math.max(1, ...data.map((d) => d.count));
  const total = data.reduce((s, d) => s + d.count, 0);
  return (
    <div className="bars" role="list">
      {data.map((d, i) => (
        <div key={`${d.value ?? d.label}-${i}`} className="bar-row" role="listitem">
          {onPick ? (
            <button className="link name" style={{ textAlign: 'left' }} onClick={() => onPick(d)} title={d.label}>
              {d.label}
            </button>
          ) : (
            <span className="name" title={d.label}>
              {d.label}
            </span>
          )}
          <div className="track" aria-hidden="true">
            <div className="fill" style={{ width: `${(d.count / max) * 100}%` }} />
          </div>
          <span className="small">
            {d.count} <span className="muted">({total ? Math.round((d.count / total) * 100) : 0}%)</span>
          </span>
        </div>
      ))}
    </div>
  );
}

/* Submissions per day (last 30 days). */
export function DailyBars({ data }: { data: { day: string; n: number }[] }) {
  const days: { day: string; n: number }[] = [];
  const byDay = new Map(data.map((d) => [d.day, Number(d.n)]));
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
    days.push({ day: d, n: byDay.get(d) ?? 0 });
  }
  const max = Math.max(1, ...days.map((d) => d.n));
  const total = days.reduce((s, d) => s + d.n, 0);
  return (
    <div>
      <div className="spark" role="img" aria-label={`${total} submissions in the last 30 days`}>
        {days.map((d) => (
          <span key={d.day} style={{ height: `${(d.n / max) * 100}%` }} title={`${d.day}: ${d.n}`} />
        ))}
      </div>
      <div className="row between small muted mt">
        <span>{days[0]!.day}</span>
        <span>{total} in 30 days</span>
        <span>today</span>
      </div>
    </div>
  );
}
