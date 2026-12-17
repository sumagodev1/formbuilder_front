import { useEffect, useMemo, useRef, useState } from 'react';
import { CITIES, FIRST, LAST, PROGRAMMES, STATUSES } from '../content';
import { Icon } from '../icons';
import { Count, seeded, useActive, useMotion } from '../motion';

/*
 * A dashboard over one local sample dataset. Every card, chart and row is computed from the same filtered records, so
 * a filter changes all of them together. New sample submissions arrive while the section is on screen.
 */
type Status = (typeof STATUSES)[number];
interface Rec {
  id: number;
  name: string;
  programme: string;
  city: string;
  status: Status;
  /* Days ago (0 = today). */
  day: number;
}
const WEIGHTS = [0.24, 0.14, 0.2, 0.16, 0.14, 0.12];

function pickWeighted(r: () => number) {
  let x = r();
  for (let i = 0; i < WEIGHTS.length; i++) {
    x -= WEIGHTS[i]!;
    if (x <= 0) return PROGRAMMES[i]!;
  }
  return PROGRAMMES[0];
}
function makeRecord(r: () => number, id: number, day: number, status?: Status): Rec {
  const s = r();
  return {
    id,
    name: `${FIRST[Math.floor(r() * FIRST.length)]} ${LAST[Math.floor(r() * LAST.length)]}`,
    programme: pickWeighted(r),
    city: CITIES[Math.floor(r() * CITIES.length)]!,
    status: status ?? (s < 0.64 ? 'Submitted' : s < 0.88 ? 'In progress' : 'Not started'),
    day,
  };
}
function sampleData(): Rec[] {
  const r = seeded(20260316);
  const out: Rec[] = [];
  for (let i = 0; i < 280; i++) out.push(makeRecord(r, 1000 + i, Math.floor(Math.pow(r(), 1.3) * 60)));
  return out.sort((a, b) => a.day - b.day || b.id - a.id);
}

const RANGES = [7, 30, 60] as const;
const STATUS_COLOUR: Record<Status, string> = { Submitted: '#E50935', 'In progress': '#F59E9E', 'Not started': '#CBD5E1' };
const COLUMNS = ['Programme', 'City', 'Status', 'Received'] as const;
type Column = (typeof COLUMNS)[number];
const appNo = (id: number) => `APP-2026-${String(id).padStart(6, '0')}`;
const when = (d: number) => (d === 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`);

export function AnalyticsPreview() {
  const ref = useRef<HTMLElement>(null);
  const active = useActive(ref);
  const { isStatic } = useMotion();
  const [data, setData] = useState<Rec[]>(sampleData);
  const [range, setRange] = useState<(typeof RANGES)[number]>(30);
  const [prog, setProg] = useState<string>('all');
  const [cols, setCols] = useState<Column[]>(['Programme', 'Status', 'Received']);
  const [fmt, setFmt] = useState<'Excel' | 'PDF' | 'CSV' | null>(null);
  const [toast, setToast] = useState<Rec | null>(null);
  const rand = useRef(seeded(77));
  const nextId = useRef(1280);

  /* A new sample submission every few seconds while visible (at most 30 in a visit). */
  useEffect(() => {
    if (!active || isStatic) return undefined;
    const t = window.setInterval(() => {
      if (nextId.current >= 1310) return;
      const rec = makeRecord(rand.current, nextId.current++, 0, 'Submitted');
      setData((d) => [rec, ...d]);
      setToast(rec);
    }, 6500);
    return () => window.clearInterval(t);
  }, [active, isStatic]);
  useEffect(() => {
    if (!toast) return undefined;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const v = useMemo(() => {
    const rows = data.filter((d) => d.day < range && (prog === 'all' || d.programme === prog));
    const submitted = rows.filter((d) => d.status === 'Submitted').length;
    const trend = Array.from({ length: range }, (_, i) => rows.filter((d) => d.day === range - 1 - i).length);
    const byKey = prog === 'all' ? PROGRAMMES.map((p) => [p, rows.filter((d) => d.programme === p).length] as const) : CITIES.map((c) => [c, rows.filter((d) => d.city === c).length] as const);
    const byStatus = STATUSES.map((s) => [s, rows.filter((d) => d.status === s).length] as const);
    return { rows, total: rows.length, submitted, incomplete: rows.length - submitted, trend, byKey: [...byKey].sort((a, b) => b[1] - a[1]), byStatus };
  }, [data, range, prog]);

  const max = Math.max(1, ...v.trend);
  const pts = v.trend.map((n, i) => [(i / Math.max(1, v.trend.length - 1)) * 320, 112 - (n / max) * 96] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const area = `${line} L320 120 L0 120 Z`;
  const barMax = Math.max(1, ...v.byKey.map(([, n]) => n));
  const circ = 2 * Math.PI * 38;
  let acc = 0;
  const filterKey = `${range}-${prog}`;
  const preview = v.rows.slice(0, 4);

  return (
    <section className="lp-sec lp-an-sec" ref={ref} data-run={active} aria-labelledby="lp-an-title">
      <div className="lp-wrap">
        <header className="lp-head">
          <p className="lp-kicker">
            <Icon name="chart" size={15} /> Analytics
          </p>
          <h2 className="lp-h2" id="lp-an-title">
            Turn submissions into insights.
          </h2>
          <p className="lp-sub">Change a filter: every number, chart and row below is worked out again from the same records.</p>
        </header>
        <div className="lp-an">
          <div className="lp-an-bar">
            <span className="lp-demo-chip">
              <Icon name="sparkle" size={12} /> Demonstration · sample data
            </span>
            <div className="lp-seg-ctl" role="group" aria-label="Date range">
              {RANGES.map((r) => (
                <button key={r} type="button" className={range === r ? 'is-on' : ''} aria-pressed={range === r} onClick={() => setRange(r)}>
                  {r} days
                </button>
              ))}
            </div>
            <label className="lp-an-sel">
              <Icon name="filter" size={14} />
              <span className="lp-sr">Programme</span>
              <select value={prog} onChange={(e) => setProg(e.target.value)}>
                <option value="all">All programmes</option>
                {PROGRAMMES.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <div className="lp-an-exp" role="group" aria-label="Export preview">
              {(['Excel', 'PDF', 'CSV'] as const).map((f) => (
                <button key={f} type="button" className={fmt === f ? 'is-on' : ''} aria-pressed={fmt === f} onClick={() => setFmt(fmt === f ? null : f)}>
                  <Icon name="download" size={13} /> {f}
                </button>
              ))}
            </div>
          </div>
          <div className="lp-an-kpis">
            {[
              ['Total applications', v.total, 'inbox'],
              ['Submitted', v.submitted, 'checkCircle'],
              ['Incomplete', v.incomplete, 'clock'],
            ].map(([l, n, ic]) => (
              <div className="lp-an-kpi" key={l as string}>
                <span className="lp-an-kic">
                  <Icon name={ic as 'inbox'} size={16} />
                </span>
                <small>{l}</small>
                <b>
                  <Count value={n as number} />
                </b>
              </div>
            ))}
            <div className="lp-an-kpi">
              <span className="lp-an-kic">
                <Icon name="activity" size={16} />
              </span>
              <small>Completion rate</small>
              <b>
                <Count value={v.total ? Math.round((v.submitted / v.total) * 1000) : 0} format={(n) => `${(n / 10).toFixed(1)}%`} />
              </b>
            </div>
          </div>
          <div className="lp-an-grid">
            <div className="lp-an-panel lp-an-trend">
              <div className="lp-an-ph">
                <b>Application trend</b>
                <small>Last {range} days</small>
              </div>
              <svg viewBox="0 0 320 120" preserveAspectRatio="none" className="lp-an-line" aria-label={`Applications per day over the last ${range} days`} role="img">
                <defs>
                  <linearGradient id="lp-an-area" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#E50935" stopOpacity=".22" />
                    <stop offset="1" stopColor="#E50935" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {[24, 56, 88].map((y) => (
                  <line key={y} x1="0" x2="320" y1={y} y2={y} className="lp-an-gl" />
                ))}
                <path d={area} fill="url(#lp-an-area)" className="lp-an-area" />
                <path key={filterKey} d={line} className="lp-an-stroke" pathLength={1} vectorEffect="non-scaling-stroke" />
              </svg>
            </div>
            <div className="lp-an-panel lp-an-dist">
              <div className="lp-an-ph">
                <b>{prog === 'all' ? 'By programme' : 'By city'}</b>
                <small>{prog === 'all' ? 'All programmes' : prog}</small>
              </div>
              <ul>
                {v.byKey.slice(0, 6).map(([k, n]) => (
                  <li key={k}>
                    <span>{k}</span>
                    <span className="lp-an-hbar">
                      <i style={{ transform: `scaleX(${n / barMax})` }} />
                    </span>
                    <b>{n}</b>
                  </li>
                ))}
              </ul>
            </div>
            <div className="lp-an-panel lp-an-donut">
              <div className="lp-an-ph">
                <b>Status</b>
                <small>{v.total} applications</small>
              </div>
              <div className="lp-donut">
                <svg viewBox="0 0 100 100" aria-hidden="true">
                  <circle cx="50" cy="50" r="38" className="lp-donut-bg" />
                  {v.byStatus.map(([s, n]) => {
                    const len = v.total ? (n / v.total) * circ : 0;
                    const el = <circle key={s} cx="50" cy="50" r="38" className="lp-donut-seg" stroke={STATUS_COLOUR[s]} strokeDasharray={`${len} ${circ - len}`} strokeDashoffset={-acc} />;
                    acc += len;
                    return el;
                  })}
                </svg>
                <div className="lp-donut-c">
                  <b>
                    <Count value={v.total ? Math.round((v.submitted / v.total) * 100) : 0} format={(n) => `${Math.round(n)}%`} />
                  </b>
                  <small>submitted</small>
                </div>
              </div>
              <ul className="lp-legend">
                {v.byStatus.map(([s, n]) => (
                  <li key={s}>
                    <i style={{ background: STATUS_COLOUR[s] }} />
                    {s}
                    <b>{n}</b>
                  </li>
                ))}
              </ul>
            </div>
            <div className="lp-an-panel lp-an-table">
              <div className="lp-an-ph">
                <b>Latest applications</b>
                <fieldset className="lp-an-cols">
                  <legend className="lp-sr">Columns</legend>
                  <Icon name="columns" size={13} />
                  {COLUMNS.map((c) => (
                    <label key={c}>
                      <input type="checkbox" checked={cols.includes(c)} onChange={(e) => setCols(e.target.checked ? COLUMNS.filter((x) => x === c || cols.includes(x)) : cols.filter((x) => x !== c))} />
                      {c}
                    </label>
                  ))}
                </fieldset>
              </div>
              <div className="lp-an-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Applicant</th>
                      {cols.map((c) => (
                        <th key={c}>{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {v.rows.slice(0, 6).map((r) => (
                      <tr key={r.id} className={r.day === 0 && r.id >= 1280 ? 'is-new' : ''}>
                        <td>
                          <span className="lp-av">{r.name[0]}</span>
                          <span>
                            <b>{r.name}</b>
                            <small>{appNo(r.id)}</small>
                          </span>
                        </td>
                        {cols.map((c) => (
                          <td key={c}>
                            {c === 'Programme' ? r.programme : c === 'City' ? r.city : c === 'Received' ? when(r.day) : <em className={`lp-badge lp-badge-${r.status.split(' ')[0]!.toLowerCase()}`}>{r.status}</em>}
                          </td>
                        ))}
                      </tr>
                    ))}
                    {v.rows.length === 0 ? (
                      <tr>
                        <td colSpan={cols.length + 1}>No applications match these filters.</td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          {fmt ? (
            <div className={`lp-exp lp-exp-${fmt.toLowerCase()}`} key={`${fmt}-${filterKey}`}>
              <div className="lp-exp-h">
                <b>
                  <Icon name={fmt === 'CSV' ? 'doc' : fmt === 'PDF' ? 'doc' : 'sheet'} size={15} /> {fmt} export preview
                </b>
                <small>
                  {v.total} rows · {cols.length + 1} columns · {range} days · {prog === 'all' ? 'all programmes' : prog}
                </small>
                <button type="button" className="lp-icobtn" onClick={() => setFmt(null)} aria-label="Close export preview">
                  <Icon name="x" size={14} />
                </button>
              </div>
              {fmt === 'CSV' ? (
                <pre>{[['Application no.', 'Applicant', ...cols].join(','), ...preview.map((r) => [appNo(r.id), r.name, ...cols.map((c) => (c === 'Programme' ? r.programme : c === 'City' ? r.city : c === 'Received' ? when(r.day) : r.status))].join(','))].join('\n')}</pre>
              ) : (
                <div className="lp-exp-sheet">
                  <table>
                    <thead>
                      <tr>
                        {fmt === 'Excel' ? <th /> : null}
                        <th>Application no.</th>
                        <th>Applicant</th>
                        {cols.map((c) => (
                          <th key={c}>{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {preview.map((r, i) => (
                        <tr key={r.id}>
                          {fmt === 'Excel' ? <th>{i + 2}</th> : null}
                          <td>{appNo(r.id)}</td>
                          <td>{r.name}</td>
                          {cols.map((c) => (
                            <td key={c}>{c === 'Programme' ? r.programme : c === 'City' ? r.city : c === 'Received' ? when(r.day) : r.status}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="lp-demo-note">Preview only. In the product, exports are prepared in the background and downloaded from the Exports page.</p>
            </div>
          ) : null}
          {toast ? (
            <div className="lp-an-toast" key={toast.id} role="status">
              <Icon name="bell" size={14} />
              <span>
                New application · <b>{toast.name}</b> · {toast.programme}
              </span>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
