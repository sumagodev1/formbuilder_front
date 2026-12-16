import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ActivityTable,
  B,
  DateRange,
  DAY,
  dayStart,
  detailLines,
  fieldNames,
  humanize,
  listOf,
  personOf,
  plural,
  textOf,
  useAddressFilters,
  UUID_RE,
  Who,
  type Described,
  type Tone,
} from '../components/activity';
import { Empty, ErrorBox, PageHead, Pager, Spinner, fmtDate, useAsync } from '../components/ui';
import { FILE_FORMATS, PERMISSION_GROUPS, sapi } from './common';
import { useStaff } from './session';

/*
 * The project's activity log, in words: "Changed the review status of application APP-0012" rather than an action code
 * and its details as JSON. The server names what each record is about (forms, members, roles, lists, applications by
 * number); an applicant is never named here, because viewing the log does not give access to applications.
 */

/* What an id in a record names, as the server found it. */
export interface Ref {
  kind: 'form' | 'role' | 'member' | 'user' | 'list' | 'item' | 'application' | 'template' | 'export';
  name?: string | null;
  email?: string | null;
  code?: string | null;
  form?: string | null;
  formName?: string | null;
  event?: string | null;
  format?: string | null;
  rows?: number | null;
}

export interface ProjectActivityRow {
  id: number;
  actor_kind: 'PLATFORM' | 'STAFF' | 'CANDIDATE' | 'SYSTEM';
  actor_id: string | null;
  actor_label: string | null;
  action: string;
  resource: string;
  resource_id: string | null;
  details: Record<string, unknown> | null;
  ip: string | null;
  user_agent: string | null;
  created_at: string;
  refs: Record<string, Ref>;
  /* The labels of the fields an edit of an application changed, by key. */
  field_labels: Record<string, string>;
}

/* The kinds the log filters by: the same keys as the server's. */
export const PROJECT_ACTIVITY_KINDS: [string, string][] = [
  ['applications', 'Applications'],
  ['forms', 'Forms'],
  ['team', 'Users and roles'],
  ['masters', 'Master data'],
  ['notifications', 'Notifications'],
  ['website', 'Website'],
  ['settings', 'Settings and branding'],
  ['exports', 'Exports'],
  ['signins', 'Sign-ins'],
  ['subscription', 'Project and subscription (Super Admin)'],
];
/* Who did it, by kind. */
const ACTOR_KINDS: [string, string][] = [
  ['STAFF', 'Team members'],
  ['CANDIDATE', 'Applicants'],
  ['PLATFORM', 'Super Admins'],
  ['SYSTEM', 'The system'],
];

/* The names the forms give the fields, for "Changed: …". */
const FORM_FIELDS: Record<string, string> = {
  name: 'Name',
  description: 'Description',
  authMode: 'Sign-in method',
  timezone: 'Time zone',
  opensLocal: 'Opening time',
  closesLocal: 'Closing time',
  targetCount: 'Target',
  hardCap: 'Hard cap',
  graceMinutes: 'Grace period',
  allowDraftViewAfterClose: 'Viewing drafts after closing',
  allowEditAfterSubmit: 'Editing after submission',
  allowMultiple: 'Several applications per person',
  applicationPrefix: 'Application number prefix',
  messages: 'Messages',
  branding: 'Branding',
};
const PROJECT_SETTINGS: Record<string, string> = {
  name: 'Project name',
  description: 'Description',
  timezone: 'Time zone',
  slug: 'Public path',
  statuses: 'Review statuses',
  contact: 'Contact details',
};
const BRANDING: Record<string, string> = {
  title: 'Title',
  headline: 'Headline',
  subheadline: 'Sub-headline',
  description: 'Description',
  instructions: 'Instructions',
  footer: 'Footer',
  terms: 'Terms',
  privacy: 'Privacy notice',
  successMessage: 'Success message',
  primaryColor: 'Primary colour',
  secondaryColor: 'Secondary colour',
  backgroundColor: 'Background colour',
  buttonColor: 'Button colour',
  logoAssetId: 'Logo',
  faviconAssetId: 'Favicon',
  bannerAssetId: 'Banner',
};
const PROJECT_FIELDS: Record<string, string> = {
  name: 'Name',
  description: 'Description',
  status: 'Status',
  timezone: 'Time zone',
  slug: 'Public path',
  maxSubmissions: 'Submission limit',
  maxUsers: 'User limit',
  maxStorageMb: 'Storage limit',
  maxForms: 'Form limit',
  planId: 'Plan',
  expiresAt: 'Expiry',
  expiresLocal: 'Expiry',
};
const LIST_FIELDS: Record<string, string> = { name: 'Name', description: 'Description', isActive: 'Active', parentListId: 'Parent list' };
const ITEM_FIELDS: Record<string, string> = { code: 'Code', label: 'Label', isActive: 'Active', parentItemId: 'Parent item' };
const EVENTS: Record<string, string> = {
  WELCOME: 'Welcome',
  DRAFT_REMINDER: 'Incomplete form reminder',
  SUBMITTED: 'Final submission',
  FORM_OPENING: 'Form opening',
  FORM_CLOSING: 'Form closing reminder',
  STATUS_CHANGED: 'Application status change',
  USER_INVITATION: 'Member invitation',
  PASSWORD_RESET: 'Candidate password reset',
};
const STAGES: Record<string, string> = { NOT_STARTED: 'Not started', IN_PROGRESS: 'In progress', DRAFT: 'Draft', SUBMITTED: 'Submitted' };
const formatOf = (v: unknown) => (typeof v === 'string' && v ? FILE_FORMATS[v.toUpperCase()] ?? v.toUpperCase() : null);
const FORM_STATES: Record<string, string> = { DRAFT: 'draft', PUBLISHED: 'published', PAUSED: 'paused', CLOSED: 'closed', ARCHIVED: 'archived' };
/* A change of a form's state, by its action: [sentence before the form's name, after it, tone]. */
const FORM_STATE_ACTIONS: Record<string, [string, string, Tone]> = {
  'form.publish': ['Published', '', 'green'],
  'form.unpublish': ['Unpublished', ' (back to draft)', 'amber'],
  'form.pause': ['Paused', '', 'amber'],
  'form.resume': ['Resumed', '', 'green'],
  'form.close': ['Closed', '', 'amber'],
  'form.reopen': ['Reopened', '', 'green'],
  'form.archive': ['Archived', '', undefined],
  'form.unarchive': ['Took', ' out of the archive', undefined],
};
const ASSETS: Record<string, string> = { LOGO: 'a logo', FAVICON: 'a favicon', BANNER: 'a banner', IMAGE: 'an image', DOCUMENT: 'a document' };

/* "applications.view" → "Applications: view". */
const permissionName = (key: string) => {
  const [module = key, action = ''] = key.split('.');
  return action ? `${PERMISSION_GROUPS[module] ?? humanize(module)}: ${humanize(action).toLowerCase()}` : humanize(key);
};
const when = (v: unknown, none: string) => (textOf(v) ? fmtDate(v as string) : none);

interface Context {
  can: (permission: string) => boolean;
}

export function describeProjectActivity(r: ProjectActivityRow, ctx: Context): Described {
  const d = r.details ?? {};
  const refs = r.refs ?? {};
  const ref = (id: unknown): Ref | undefined => (typeof id === 'string' ? refs[id] : undefined);
  const notes: ReactNode[] = [];
  const say = (tag: string, tone: Tone, sentence: ReactNode): Described => ({ tag, tone, text: sentence, notes: notes.filter(Boolean) });
  const changed = listOf(d.changed);

  /* The things a record is about, as links where the viewer may open them. */
  const form = (id: unknown, kept?: unknown): ReactNode => {
    const f = ref(id);
    if (f?.kind === 'form' && typeof id === 'string') return ctx.can('forms.view') ? <Link to={`/manage/forms/${id}`}>{f.name}</Link> : <B>{f.name}</B>;
    return textOf(kept) ? <B>{kept as string}</B> : 'a deleted form';
  };
  const application = (id: unknown, kept?: unknown): ReactNode => {
    const a = ref(id);
    const number = (a?.kind === 'application' ? a.name : null) ?? textOf(kept);
    const label = number ? <>application <B>{number}</B></> : 'a draft application';
    const linked = a?.kind === 'application' && typeof id === 'string' && ctx.can('applications.view') ? <Link to={`/manage/applications/${id}`}>{label}</Link> : label;
    return a?.formName ? <>{linked} ({a.formName})</> : linked;
  };
  const person = (id: unknown, kept?: unknown): ReactNode => {
    const p = ref(id);
    if (p && (p.kind === 'member' || p.kind === 'user')) return <><B>{p.name}</B>{p.email ? <span className="muted"> ({p.email})</span> : null}</>;
    return textOf(kept) ? <B>{kept as string}</B> : 'a person no longer in the project';
  };
  const names = (ids: unknown, none: string) => {
    const list = listOf(ids).map((id) => ref(id)?.name ?? 'a deleted one');
    return list.length ? list.join(', ') : none;
  };
  const list = (id: unknown, kept?: unknown): ReactNode => {
    const l = ref(id);
    if (l?.kind === 'list' && typeof id === 'string') return ctx.can('masters.view') ? <Link to={`/manage/masters/${id}`}>{l.name}</Link> : <B>{l.name}</B>;
    return textOf(kept) ? <B>{kept as string}</B> : 'a deleted list';
  };
  const item = (id: unknown, kept?: unknown): ReactNode => {
    const i = ref(id);
    return i?.kind === 'item' ? <B>{i.name}{i.code ? ` (${i.code})` : ''}</B> : textOf(kept) ? <B>{kept as string}</B> : 'a deleted item';
  };
  const role = (id: unknown, kept?: unknown): ReactNode => <B>{(ref(id)?.kind === 'role' ? ref(id)?.name : null) ?? textOf(kept) ?? 'a deleted role'}</B>;
  const fieldsNote = (keys: string[]) => {
    if (keys.length) notes.push(`Changed: ${keys.map((k) => r.field_labels?.[k] ?? humanize(k)).join(', ')}`);
  };

  switch (r.action) {
    /* ------------------------------------------------------------------------------------------ applications */
    case 'application.started':
      return say('Application', 'blue', <>Started an application on {form(d.formId)}</>);
    case 'application.submitted':
      return say('Application', 'green', <>Submitted {application(r.resource_id, d.number)} on {form(d.formId)}</>);
    case 'application.edited_by_candidate':
      fieldsNote(listOf(d.fields));
      return say('Application', 'blue', <>Changed their answers in {application(r.resource_id)}</>);
    case 'application.edited':
      fieldsNote(listOf(d.fields));
      return say('Application', 'blue', <>Edited the answers of {application(r.resource_id)}</>);
    case 'application.status_changed':
      notes.push(`Review status: ${textOf(d.from) ?? 'none'} → ${textOf(d.to) ?? 'none'}`);
      return say('Review', 'indigo', <>Changed the review status of {application(r.resource_id)}</>);
    case 'application.assigned': {
      const ids = listOf(d.membershipIds);
      if (!ids.length) return say('Review', undefined, <>Removed everyone assigned to {application(r.resource_id)}</>);
      return say('Review', 'indigo', <>Assigned {application(r.resource_id)} to <B>{names(ids, 'nobody')}</B></>);
    }
    case 'document.opened':
      return say('Document', undefined, <>Opened a document of {application(d.applicationId)}</>);
    case 'application.trashed':
      return say('Application', 'red', <>Moved {application(r.resource_id, d.number)} to the trash</>);
    case 'application.restored':
      return say('Application', 'green', <>Restored {application(r.resource_id)} from the trash</>);
    case 'application.purged':
      if (typeof d.documents === 'number' && d.documents) notes.push(`${plural(d.documents, 'document')} deleted with it`);
      return say('Application', 'red', <>Deleted application <B>{textOf(d.number) ?? 'without a number'}</B> permanently</>);

    /* --------------------------------------------------------------------------------------------- exports */
    case 'applications.export_requested': {
      const bits = [
        formatOf(d.format),
        Array.isArray(d.columns) ? plural(d.columns.length, 'column') : null,
        typeof d.filters === 'number' && d.filters ? plural(d.filters, 'filter') : null,
        textOf(d.stage) ? `Stage: ${STAGES[d.stage as string] ?? humanize(d.stage as string)}` : null,
      ].filter(Boolean);
      if (bits.length) notes.push(bits.join(' · '));
      return say('Export', 'blue', <>Exported the applications of {form(d.formId)}</>);
    }
    case 'applications.export_downloaded': {
      const e = ref(r.resource_id);
      if (e?.kind === 'export') notes.push([formatOf(e.format), typeof e.rows === 'number' ? plural(e.rows, 'row') : null].filter(Boolean).join(' · '));
      return say('Export', undefined, 'Downloaded an export');
    }
    case 'report.downloaded':
      notes.push([formatOf(d.format), textOf(d.stage) ? `Stage: ${STAGES[d.stage as string] ?? humanize(d.stage as string)}` : 'All stages'].filter(Boolean).join(' · '));
      return say('Export', undefined, <>Downloaded the report by <B>{textOf(d.field) ?? 'a field'}</B> of {form(d.formId)}</>);

    /* ----------------------------------------------------------------------------------------------- forms */
    case 'form.created':
      if (textOf(d.slug)) notes.push(`Public path /${d.slug as string}`);
      return say('Form', 'green', <>Created the form {form(r.resource_id, d.name)}</>);
    case 'form.settings_changed':
      notes.push(changed.length ? `Changed: ${fieldNames(changed, FORM_FIELDS)}` : 'Saved without changes');
      if (changed.includes('opensLocal')) notes.push(`Opens: ${when(d.opensAt, 'no opening time')}`);
      if (changed.includes('closesLocal')) notes.push(`Closes: ${when(d.closesAt, 'no closing time')}`);
      return say('Form', 'blue', <>Changed the settings of {form(r.resource_id)}</>);
    case 'form.slug_changed':
      notes.push(`/${textOf(d.from) ?? '—'} → /${textOf(d.to) ?? '—'}`);
      return say('Form', 'blue', <>Changed the public path of {form(r.resource_id)}</>);
    case 'form.draft_saved':
      if (typeof d.version === 'number') notes.push(`Version ${d.version}`);
      if (typeof d.issues === 'number' && d.issues) notes.push(`${plural(d.issues, 'issue')} to fix before publishing`);
      return say('Form', undefined, <>Saved a draft of {form(r.resource_id)}</>);
    case 'form.draft_discarded':
      return say('Form', 'amber', <>Discarded the draft{typeof d.version === 'number' ? ` (version ${d.version})` : ''} of {form(r.resource_id)}</>);
    case 'form.published':
      return say('Form', 'green', <>Published {typeof d.version === 'number' ? `version ${d.version} of ` : ''}{form(r.resource_id)}</>);
    case 'form.rolled_back':
      if (typeof d.discardedDraft === 'number') notes.push(`The draft (version ${d.discardedDraft}) was discarded`);
      return say('Form', 'amber', <>Went back to version {String(d.from ?? '?')} of {form(r.resource_id)}{typeof d.version === 'number' ? `, as version ${d.version}` : ''}</>);
    case 'form.duplicated':
      return say('Form', 'green', <>Copied {form(d.from)} as {form(r.resource_id)}</>);
    case 'form.deleted':
      if (textOf(d.slug)) notes.push(`Public path /${d.slug as string}`);
      return say('Form', 'red', <>Deleted the form <B>{textOf(d.name) ?? 'without a name'}</B></>);
    case 'project.default_form_changed':
      return say('Form', 'blue', <>Made {form(r.resource_id)} the project's default form</>);
    case 'dashboard.config_changed':
      return say('Dashboard', undefined, <>Changed the dashboard of {form(r.resource_id)}</>);

    /* ------------------------------------------------------------------------------------------ master data */
    case 'master.list_created':
      return say('Master data', 'green', <>Created the master list {list(r.resource_id, d.name)}</>);
    case 'master.list_updated':
      notes.push(changed.length ? `Changed: ${fieldNames(changed, LIST_FIELDS)}` : 'Saved without changes');
      return say('Master data', 'blue', <>Changed the master list {list(r.resource_id)}</>);
    case 'master.list_deleted':
      return say('Master data', 'red', <>Deleted the master list <B>{textOf(d.name) ?? 'without a name'}</B></>);
    case 'master.item_created':
      return say('Master data', 'green', <>Added {item(r.resource_id, d.code)} to {list(d.listId)}</>);
    case 'master.items_imported': {
      const added = typeof d.added === 'number' ? d.added : 0;
      if (typeof d.given === 'number' && d.given > added) notes.push(`${plural(d.given - added, 'item')} skipped (already in the list)`);
      return say('Master data', 'green', <>Imported {plural(added, 'item')} into {list(r.resource_id)}</>);
    }
    case 'master.item_updated':
      if (changed.length === 1 && changed[0] === 'isActive' && typeof d.isActive === 'boolean')
        return say('Master data', d.isActive ? 'green' : 'amber', <>{d.isActive ? 'Activated' : 'Deactivated'} the item {item(r.resource_id)}</>);
      notes.push(changed.length ? `Changed: ${fieldNames(changed, ITEM_FIELDS)}` : 'Saved without changes');
      return say('Master data', 'blue', <>Changed the item {item(r.resource_id)}</>);
    case 'master.item_moved':
      return say('Master data', undefined, <>Moved {item(r.resource_id)} {d.place === 'after' ? 'after' : 'before'} {item(d.targetId)} in {list(d.listId)}</>);
    case 'master.item_deleted':
      return say('Master data', 'red', <>Deleted the item <B>{textOf(d.code) ?? 'without a code'}</B> from {list(d.listId)}</>);

    /* ------------------------------------------------------------------------------------- users and roles */
    case 'member.invited':
      notes.push(`Roles: ${names(d.roleIds, 'none')}`);
      notes.push(d.existingUser ? 'An existing account' : d.mode === 'password' ? 'A new account with a temporary password' : 'Invited by e-mail');
      return say('User', 'green', <>Added {person(r.resource_id)} to the project</>);
    case 'member.roles_changed':
      notes.push(`Roles: ${names(d.before, 'none')} → ${names(d.after, 'none')}`);
      return say('User', 'indigo', <>Changed the roles of {person(r.resource_id)}</>);
    case 'member.activated':
      return say('User', 'green', <>Activated {person(r.resource_id)}</>);
    case 'member.deactivated':
      notes.push('They can no longer sign in to this project');
      return say('User', 'red', <>Deactivated {person(r.resource_id)}</>);
    case 'member.invitation_resent':
      notes.push('The link of the previous invitation stopped working');
      return say('User', 'blue', <>Sent {person(r.resource_id)} a new invitation</>);
    case 'member.removed':
      return say('User', 'red', <>Removed {person(r.resource_id, d.email)} from the project</>);
    case 'role.created': {
      const perms = listOf(d.permissions);
      notes.push([plural(perms.length, 'permission'), d.recordScope === 'ASSIGNED' ? 'Only the applications assigned to them' : 'All applications', listOf(d.formIds).length ? `Forms: ${names(d.formIds, '')}` : null].filter(Boolean).join(' · '));
      return say('Role', 'green', <>Created the role {role(r.resource_id, d.name)}</>);
    }
    case 'role.updated': {
      const added = listOf(d.added);
      const removed = listOf(d.removed);
      if (added.length) notes.push(`Allowed: ${added.map(permissionName).join(', ')}`);
      if (removed.length) notes.push(`No longer allowed: ${removed.map(permissionName).join(', ')}`);
      if (d.recordScope) notes.push(d.recordScope === 'ASSIGNED' ? 'Sees only the applications assigned to its members' : 'Sees all applications');
      if (listOf(d.formIds).length) notes.push(`Forms: ${names(d.formIds, '')}`);
      return say('Role', 'blue', <>Changed the role {role(r.resource_id, d.name)}</>);
    }
    case 'role.deleted':
      return say('Role', 'red', <>Deleted the role <B>{textOf(d.name) ?? 'without a name'}</B></>);
    case 'project.admin_added':
      notes.push(d.existingUser ? 'An existing account' : d.mode === 'password' ? 'A new account with a temporary password' : 'Invited by e-mail');
      return say('User', 'green', <>Added {person(r.resource_id)} as a Project Administrator</>);
    case 'project.admin_credentials_reset':
      return say('User', 'blue', d.kind === 'INVITE' ? <>Sent {person(r.resource_id)} a new invitation</> : <>Sent {person(r.resource_id)} a password reset link</>);
    case 'project.admin_activated':
      return say('User', 'green', <>Activated the Project Administrator {person(d.userId)}</>);
    case 'project.admin_deactivated':
      return say('User', 'red', <>Deactivated the Project Administrator {person(d.userId)}</>);

    /* --------------------------------------------------------------------------------------- notifications */
    case 'notification.template_changed': {
      const t = ref(r.resource_id);
      const name = t?.kind === 'template' ? (t.event ? EVENTS[t.event] ?? humanize(t.event) : t.name) : null;
      const which = name ? <>the <B>{name}</B> e-mail</> : 'an e-mail';
      if (typeof d.enabled === 'boolean') return say('Notification', d.enabled ? 'green' : 'amber', <>Turned {d.enabled ? 'on' : 'off'} {which}</>);
      return say('Notification', 'blue', <>Changed {which}</>);
    }
    case 'notification.template_created':
      return say('Notification', 'green', <>Added a <B>{EVENTS[textOf(d.event) ?? ''] ?? humanize(textOf(d.event) ?? 'new')}</B> e-mail for {form(d.formId)}</>);
    case 'notification.template_deleted':
      return say('Notification', 'red', "Deleted a form's own e-mail, so the project's is used again");
    case 'notification.retried':
      return say('Notification', undefined, 'Sent a failed e-mail again');

    /* --------------------------------------------------------------------------------------------- website */
    case 'website.published':
      notes.push([typeof d.version === 'number' ? `Version ${d.version}` : null, typeof d.sections === 'number' ? plural(d.sections, 'section') : null].filter(Boolean).join(' · '));
      return say('Website', 'green', 'Published the website');
    case 'website.enabled':
      return say('Website', 'green', "Made the website open first at the project's address");
    case 'website.disabled':
      return say('Website', 'amber', "Stopped opening the website first at the project's address");
    case 'website.reset':
      return say('Website', 'amber', <>Started the website draft again from the <B>{humanize(textOf(d.template) ?? 'default')}</B> template</>);
    case 'website.version_restored':
      return say('Website', 'amber', <>Brought back version {String(d.version ?? '?')} of the website as the draft</>);
    case 'project.asset_uploaded':
      return say('File', undefined, <>Uploaded {ASSETS[textOf(d.kind) ?? ''] ?? 'a file'}{textOf(d.name) ? <> <B>{d.name as string}</B></> : null}</>);

    /* -------------------------------------------------------------------------------------------- settings */
    case 'project.settings_changed':
      notes.push(changed.length ? `Changed: ${fieldNames(changed, PROJECT_SETTINGS)}` : 'Saved without changes');
      if (textOf(d.slugFrom)) notes.push(`Public path: /${d.slugFrom as string}${textOf(d.slug) ? ` → /${d.slug as string}` : ''}`);
      return say('Settings', 'blue', 'Changed the project settings');
    case 'project.branding_changed': {
      const fields = listOf(d.fields);
      notes.push(fields.length ? `Changed: ${fieldNames(fields, BRANDING)}` : 'Saved without changes');
      return say('Branding', 'blue', "Changed the project's branding");
    }

    /* -------------------------------------------------------------------------------------------- sign-ins */
    case 'staff.login':
      return say('Sign-in', 'green', 'Signed in');
    case 'staff.project_selected':
      return say('Sign-in', undefined, 'Opened this project');
    case 'staff.project_switched':
      return say('Sign-in', undefined, 'Switched to this project');
    case 'candidate.registered':
      return say('Applicant', 'green', 'Created an applicant account');
    case 'candidate.verified':
      return say('Applicant', undefined, 'Verified their e-mail address');
    case 'candidate.password_reset':
      return say('Applicant', undefined, 'Reset their password');

    /* --------------------------------------------------------------------------- the Super Admin's changes */
    case 'project.created':
      return say('Project', 'green', 'Created this project');
    case 'project.updated':
      notes.push(changed.length ? `Changed: ${fieldNames(changed, PROJECT_FIELDS)}` : 'Saved without changes');
      if ('expiresAt' in d || 'expiresBefore' in d) notes.push(`Expiry: ${when(d.expiresBefore, 'none')} → ${when(d.expiresAt, 'none')}`);
      return say('Project', 'blue', 'Changed the project');
    case 'project.active':
      return say('Project', 'green', 'Activated the project');
    case 'project.inactive':
      return say('Project', 'amber', 'Deactivated the project');
    case 'project.archived':
      return say('Project', 'red', 'Archived the project');
    case 'project.plan_changed':
      notes.push(`New plan: ${textOf(d.plan) ?? 'none'}`);
      if ('expiresAt' in d) notes.push(`Expiry: ${when(d.expiresAt, 'none')}`);
      return say('Subscription', 'indigo', "Changed the project's plan");
    case 'project.subscription_renewed':
      notes.push(`Expiry: ${when(d.from, 'none')} → ${when(d.to, 'none')}`);
      return say('Subscription', 'green', 'Renewed the subscription');

    default: {
      /* A change of a form's state ("form.pause"), or an action this page does not know yet, in words. */
      const state = FORM_STATE_ACTIONS[r.action];
      if (state) {
        if (textOf(d.from) && textOf(d.to)) notes.push(`Status: ${FORM_STATES[d.from as string] ?? d.from} → ${FORM_STATES[d.to as string] ?? d.to}`);
        return say('Form', state[2], <>{state[0]} {form(r.resource_id)}{state[1]}</>);
      }
      notes.push(...detailLines(Object.fromEntries(Object.entries(d).filter(([k]) => !/id$/i.test(k) && !/ids$/i.test(k)))));
      return say(humanize(r.action.split('.')[0] ?? r.action), undefined, humanize(r.action));
    }
  }
}

/* Who did it. An applicant is never named: viewing the log does not give access to applications. */
function whoOf(r: ProjectActivityRow, me: string | null): ReactNode {
  if (r.actor_kind === 'CANDIDATE') return <Who name="An applicant" />;
  if (r.actor_kind === 'SYSTEM') return <Who name="The system" sub="Automatic" />;
  const p = personOf(r.actor_label);
  if (r.actor_kind === 'PLATFORM') return <Who name={p?.name ?? 'A Super Admin'} sub="Super Admin" />;
  return p ? <Who name={p.name} sub={p.email} you={!!r.actor_id && r.actor_id === me} /> : <span className="muted">Unknown</span>;
}

export function ActivityPage() {
  const s = useStaff();
  const me = s.user?.id ?? null;
  const f = useAddressFilters<'search' | 'kind' | 'who' | 'from' | 'to'>();
  const { page } = f;
  const search = f.pick('search');
  const kind = f.pick('kind', (v) => PROJECT_ACTIVITY_KINDS.some(([k]) => k === v));
  /* Who: a kind of actor (STAFF, CANDIDATE…) or one team member (their id). */
  const who = f.pick('who', (v) => UUID_RE.test(v) || ACTOR_KINDS.some(([k]) => k === v));
  const from = f.pick('from', (v) => DAY.test(v));
  const to = f.pick('to', (v) => DAY.test(v));
  const filtered = !!(search || kind || who || from || to);

  const people = useAsync(async () => (await sapi<{ id: string; label: string }[]>('/manage/audit/people')).data, []);
  const list = useAsync(
    async () =>
      await sapi<ProjectActivityRow[]>('/manage/audit', {
        query: {
          page,
          limit: 50,
          kind: kind || undefined,
          search: search || undefined,
          actorKind: who && !UUID_RE.test(who) ? who : undefined,
          actorId: UUID_RE.test(who) ? who : undefined,
          from: from ? dayStart(from) : undefined,
          to: to ? dayStart(to, 1) : undefined,
        },
      }),
    [page, kind, who, search, from, to],
  );
  const ctx: Context = { can: s.can };

  return (
    <>
      <PageHead title="Activity log" sub="Who did what in this project, newest first. Read-only; passwords, codes and answers are never recorded." actions={s.can('audit.sign_ins') ? <Link className="btn" to="/manage/security?tab=history">Sign-in history</Link> : null} />
      <div className="card mb row">
        <input className="inp" style={{ width: 340 }} type="search" placeholder="Search person, form, application no. or IP" value={search} onChange={(e) => f.update({ search: e.target.value })} aria-label="Search" />
        <select className="inp" style={{ width: 210 }} value={kind} onChange={(e) => f.update({ kind: e.target.value })} aria-label="Kind of activity">
          <option value="">Every kind of activity</option>
          {PROJECT_ACTIVITY_KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select className="inp" style={{ width: 200 }} value={who} onChange={(e) => f.update({ who: e.target.value })} aria-label="Who">
          <option value="">Everyone</option>
          <optgroup label="By kind">
            {ACTOR_KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </optgroup>
          {people.data?.length ? (
            <optgroup label="Team members">
              {people.data.map((p) => <option key={p.id} value={p.id}>{personOf(p.label)?.name ?? p.label}{p.id === me ? ' (you)' : ''}</option>)}
            </optgroup>
          ) : null}
          {UUID_RE.test(who) && !people.data?.some((p) => p.id === who) ? <option value={who}>{people.data ? 'Unknown person' : 'Loading…'}</option> : null}
        </select>
        <DateRange from={from} to={to} onChange={(key, value) => f.update({ [key]: value })} />
        {filtered ? <button type="button" className="btn ghost sm" onClick={f.clear}>Clear filters</button> : null}
      </div>
      <ErrorBox error={list.error} />
      {!list.data ? (list.error ? null : <Spinner />) : !list.data.data.length ? (
        <div className="card">
          {filtered ? <Empty title="No activity matches these filters"><button type="button" className="btn sm" onClick={f.clear}>Clear filters</button></Empty> : <Empty title="No activity yet" />}
        </div>
      ) : (
        <div className="card flush">
          <div className="table-wrap">
            <ActivityTable rows={list.data.data} describe={(r) => describeProjectActivity(r, ctx)} who={(r) => whoOf(r, me)} />
          </div>
          {list.data.meta ? <Pager meta={list.data.meta} onPage={f.setPage} /> : null}
        </div>
      )}
    </>
  );
}
