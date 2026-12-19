import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Confirm, Empty, ErrorBox, LifecycleBadge, PageHead, Spinner, useToast } from '../components/ui';
import { sapi, useForms, type FormSummary } from './common';
import { useStaff } from './session';

/*
 * Scheduling: every form's window, target, cap and state in one place, with the manual actions (pause, resume, close,
 * reopen). Pause and close always override the dates; a target never closes a form, a hard cap does. The schedule itself
 * is edited in the form's "Settings & schedule" tab.
 */
const ACTIONS: Record<string, { action: string; label: string; body: string }[]> = {
  PUBLISHED: [
    { action: 'pause', label: 'Pause', body: 'Candidates see the maintenance message until you resume.' },
    { action: 'close', label: 'Close', body: 'No new applications or submissions until you reopen it.' },
  ],
  PAUSED: [
    { action: 'resume', label: 'Resume', body: 'The form follows its schedule again.' },
    { action: 'close', label: 'Close', body: 'No new applications or submissions until you reopen it.' },
  ],
  CLOSED: [{ action: 'reopen', label: 'Reopen', body: 'The form follows its schedule again.' }],
};

const when = (local: string | null | undefined) => (local ? local.replace('T', ' ') : '—');

export default function SchedulingPage() {
  const s = useStaff();
  const toast = useToast();
  const forms = useForms<FormSummary>();
  const [confirm, setConfirm] = useState<{ form: FormSummary; action: string; label: string; body: string } | null>(null);
  return (
    <>
      <PageHead title="Scheduling" sub="Opening and closing times, targets and caps of every form. Pause or close override the dates; a target never closes a form, a hard cap does." />
      <ErrorBox error={forms.error} />
      {forms.loading ? <Spinner /> : !forms.data?.length ? (
        <div className="card"><Empty title="No forms yet" /></div>
      ) : (
        <div className="card flush table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Form</th>
                <th>Status</th>
                <th>Opens</th>
                <th>Closes</th>
                <th>Time zone</th>
                <th>Submitted / target</th>
                <th>Hard cap</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {forms.data.map((f) => (
                <tr key={f.id}>
                  <td><Link to={`/manage/forms/${f.id}/settings`}><strong>{f.name}</strong></Link></td>
                  <td><LifecycleBadge lifecycle={f.lifecycle} /></td>
                  <td className="small">{when(f.opens_local)}</td>
                  <td className="small">{when(f.closes_local)}</td>
                  <td className="small">{f.timezone}</td>
                  <td>{f.submitted_count} / {f.target_count ?? '—'}</td>
                  <td>{f.hard_cap ?? '—'}</td>
                  <td>
                    <div className="row">
                      {s.can('forms.activate')
                        ? (ACTIONS[f.state] ?? []).map((a) => (
                            <button key={a.action} className="btn sm" onClick={() => setConfirm({ form: f, ...a })}>
                              {a.label}
                            </button>
                          ))
                        : null}
                      {s.can('forms.edit') ? <Link className="btn sm" to={`/manage/forms/${f.id}/settings`}>Edit schedule</Link> : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {confirm ? (
        <Confirm
          title={`${confirm.label}: ${confirm.form.name}`}
          confirmLabel={confirm.label}
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            await sapi(`/manage/forms/${confirm.form.id}/state`, { method: 'POST', body: { action: confirm.action } });
            toast('Saved');
            forms.reload();
          }}
        >
          {confirm.body}
        </Confirm>
      ) : null}
    </>
  );
}
