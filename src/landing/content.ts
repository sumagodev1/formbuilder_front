import type { IconName } from './icons';

/*
 * Every text and sample record of the landing page. Product claims here are checked against the platform itself
 * (field types, validation, schedules, roles, exports, candidate drafts); demo data is illustrative and is labelled so
 * on the page. Nothing here is a real customer, statistic or record.
 */

export const NAV = [
  { id: 'features', label: 'Features' },
  { id: 'how-it-works', label: 'How It Works' },
  { id: 'use-cases', label: 'Use Cases' },
  { id: 'demo', label: 'Live Demo' },
  { id: 'faq', label: 'FAQ' },
] as const;

export const HERO = {
  eyebrow: 'Dynamic Form Builder · No code required',
  lines: [
    { lead: 'Build ', key: 'Forms.' },
    { lead: 'Manage ', key: 'Applications.' },
    { lead: 'Simplify ', key: 'Every Programme.' },
  ],
  text: 'Create powerful registration forms, manage applications, automate data collection and track submissions across multiple programmes — all from one platform, without writing code.',
  capabilities: ['25 field types', 'Multi-page forms', 'Role-based access', 'Excel, PDF & CSV exports'],
};

/* The hero demonstration: one loop through the product, in beats (ms). Scenes: see HERO_SCENES. */
export const HERO_SCENES = ['Create', 'Build', 'Validate', 'Publish', 'Register', 'Track'] as const;
export const HERO_BEATS: readonly { scene: number; ms: number }[] = [
  { scene: 0, ms: 650 }, // 0 new project
  { scene: 0, ms: 1350 }, // 1 name types
  { scene: 0, ms: 650 }, // 2 logo
  { scene: 0, ms: 650 }, // 3 brand colour
  { scene: 0, ms: 800 }, // 4 create → project created
  { scene: 1, ms: 650 }, // 5 builder, cursor to the library
  { scene: 1, ms: 820 }, // 6 drag full name
  { scene: 1, ms: 700 }, // 7 email
  { scene: 1, ms: 700 }, // 8 mobile
  { scene: 1, ms: 700 }, // 9 dropdown
  { scene: 1, ms: 950 }, // 10 upload → form saved
  { scene: 2, ms: 700 }, // 11 select mobile, settings open
  { scene: 2, ms: 650 }, // 12 required
  { scene: 2, ms: 850 }, // 13 pattern types
  { scene: 2, ms: 1050 }, // 14 invalid value
  { scene: 2, ms: 1100 }, // 15 corrected → validation successful
  { scene: 3, ms: 600 }, // 16 cursor to publish
  { scene: 3, ms: 750 }, // 17 publishing
  { scene: 3, ms: 1350 }, // 18 published, public address
  { scene: 4, ms: 850 }, // 19 mobile registration
  { scene: 4, ms: 1650 }, // 20 details typed
  { scene: 4, ms: 1250 }, // 21 document uploads
  { scene: 4, ms: 600 }, // 22 submit
  { scene: 4, ms: 1350 }, // 23 acknowledgement
  { scene: 5, ms: 850 }, // 24 dashboard
  { scene: 5, ms: 950 }, // 25 counts and chart
  { scene: 5, ms: 1450 }, // 26 new row
  { scene: 6, ms: 650 }, // 27 back to the start
];

export const HERO_TOASTS: readonly { beat: number; until: number; text: string; icon: IconName }[] = [
  { beat: 4, until: 5, text: 'Project created', icon: 'check' },
  { beat: 10, until: 11, text: 'Form saved', icon: 'save' },
  { beat: 15, until: 16, text: 'Validation successful', icon: 'check' },
  { beat: 18, until: 19, text: 'Published successfully', icon: 'globe' },
  { beat: 21, until: 22, text: 'Document uploaded', icon: 'upload' },
  { beat: 23, until: 24, text: 'Application received', icon: 'inbox' },
  { beat: 26, until: 27, text: 'Dashboard updated', icon: 'chart' },
];

export const HERO_FORM = {
  project: 'Summer Internship Programme',
  slug: 'summerinternship',
  fields: [
    { key: 'name', type: 'text' as IconName, label: 'Full name', lib: 'Text' },
    { key: 'email', type: 'email' as IconName, label: 'Email address', lib: 'Email' },
    { key: 'mobile', type: 'phone' as IconName, label: 'Mobile number', lib: 'Mobile' },
    { key: 'track', type: 'select' as IconName, label: 'Programme track', lib: 'Dropdown' },
    { key: 'resume', type: 'upload' as IconName, label: 'Résumé (PDF)', lib: 'Upload' },
  ],
  pattern: '[6-9][0-9]{9}',
  candidate: { name: 'Aarav Sharma', email: 'aarav@example.com', mobile: '9876543210', track: 'Web development' },
  applicationNo: 'SIP-2026-000128',
};

/* The use-case strip; `tab` opens that use case in the gallery. */
export const MARQUEE: readonly { label: string; icon: IconName; tab: string }[] = [
  { label: 'Internship Registrations', icon: 'briefcase', tab: 'internship' },
  { label: 'Scholarship Applications', icon: 'award', tab: 'scholarship' },
  { label: 'College Admissions', icon: 'graduation', tab: 'education' },
  { label: 'Recruitment', icon: 'users', tab: 'recruitment' },
  { label: 'Training Programmes', icon: 'book', tab: 'training' },
  { label: 'Surveys', icon: 'clipboard', tab: 'surveys' },
  { label: 'Feedback Forms', icon: 'chat', tab: 'surveys' },
  { label: 'Event Registrations', icon: 'ticket', tab: 'events' },
  { label: 'Student Applications', icon: 'school', tab: 'education' },
];

/* Interactive playground: the field types it offers (a subset of the platform's 25). */
export type PgType = 'text' | 'email' | 'phone' | 'select' | 'checkbox' | 'radio' | 'date' | 'upload' | 'textarea' | 'number';
export const PG_LIBRARY: readonly { type: PgType; label: string; defaultLabel: string; placeholder: string }[] = [
  { type: 'text', label: 'Text Input', defaultLabel: 'Full name', placeholder: 'As on your ID' },
  { type: 'email', label: 'Email', defaultLabel: 'Email address', placeholder: 'name@example.com' },
  { type: 'phone', label: 'Mobile Number', defaultLabel: 'Mobile number', placeholder: '10-digit mobile' },
  { type: 'select', label: 'Dropdown', defaultLabel: 'Programme', placeholder: 'Choose one' },
  { type: 'checkbox', label: 'Checkbox', defaultLabel: 'I confirm the details are correct', placeholder: '' },
  { type: 'radio', label: 'Radio Button', defaultLabel: 'Mode of attendance', placeholder: '' },
  { type: 'date', label: 'Date Picker', defaultLabel: 'Date of birth', placeholder: '' },
  { type: 'upload', label: 'File Upload', defaultLabel: 'Upload document', placeholder: 'PDF or image, up to 5 MB' },
  { type: 'textarea', label: 'Text Area', defaultLabel: 'Statement of purpose', placeholder: 'A few lines about you' },
  { type: 'number', label: 'Number', defaultLabel: 'Percentage in last exam', placeholder: '0 – 100' },
];
export const PG_OPTIONS: Partial<Record<PgType, string[]>> = {
  select: ['Web development', 'Data analytics', 'Design'],
  radio: ['Online', 'In person'],
};

export const FEATURES = {
  build: {
    title: 'Dynamic form builder',
    text: 'Pages, sections, 25 field types, conditional logic, calculations, master data and versioned publishing.',
    chips: ['25 field types', 'Pages & sections', 'Conditional logic', 'Calculations', 'Master data', 'Versioned publishing'],
  },
  url: {
    title: 'Your own public address',
    text: 'Every project and form is reachable at a clean path, ready to share as a link or a QR code.',
    urls: ['formb.sumago.ai/internshipprogram', 'formb.sumago.ai/internshipprogram/feedback'],
  },
  schedule: {
    title: 'Schedules and caps',
    text: 'Opening and closing times in your time zone, pause and maintenance messages, targets and hard caps.',
  },
  secure: {
    title: 'Secure by design',
    text: 'Strict project isolation, custom roles with field-level access, masked sensitive data and a full activity log.',
  },
  dash: {
    title: 'Live dashboards',
    text: 'Configurable columns, filters, cards and charts from your submissions, with Excel, PDF and CSV exports.',
  },
  candidate: {
    title: 'Candidate friendly',
    text: 'Saved as they type, resume later by e-mail link, file uploads, step-by-step progress and an acknowledgement on submission.',
    steps: ['Personal', 'Education', 'Documents', 'Review'],
  },
};

export const WORKFLOW: readonly { n: string; title: string; text: string; points: string[] }[] = [
  {
    n: '01',
    title: 'Create your project',
    text: 'Each programme gets its own workspace with its own forms, people, branding, website and data.',
    points: ['Name and public address', 'Logo and colours', 'Staff invited by e-mail'],
  },
  {
    n: '02',
    title: 'Design your form',
    text: 'Drag fields onto pages and sections. Choose from 25 field types, lists from master data and calculated values.',
    points: ['Pages and sections', 'Repeating groups', 'Help texts and placeholders'],
  },
  {
    n: '03',
    title: 'Configure rules and schedules',
    text: 'Show fields only when they apply, validate every answer and decide when the form opens, closes or pauses.',
    points: ['Conditional logic', 'Validation and patterns', 'Opening dates, targets and hard caps'],
  },
  {
    n: '04',
    title: 'Publish and share',
    text: 'Publish a version and share its clean address or QR code. Edits stay in a draft until you publish again.',
    points: ['Versioned publishing', 'Clean public URLs', 'Project website'],
  },
  {
    n: '05',
    title: 'Collect applications',
    text: 'Candidates fill in the form on any device; their answers are saved as they type and checked before submission.',
    points: ['Save and resume', 'Document uploads', 'Acknowledgement with an application number'],
  },
  {
    n: '06',
    title: 'Analyse submissions',
    text: 'Follow progress on dashboards, filter and review applications and export exactly the columns you need.',
    points: ['Dashboards and reports', 'Filters and columns', 'Excel, PDF and CSV'],
  },
];

/* The conditional-logic demo's validation examples, checked with the platform's own rules. */
export const LOGIC_CHECKS: readonly { id: string; label: string; field: string; bad: string; good: string; error: string; rule: string }[] = [
  { id: 'required', label: 'Required', field: 'Full name', bad: '', good: 'Priya Nair', error: 'Full name is required', rule: 'Required field' },
  { id: 'email', label: 'Email', field: 'Email address', bad: 'priya@mail', good: 'priya@example.com', error: 'Email address must be a valid email address', rule: 'Valid e-mail address' },
  { id: 'mobile', label: 'Indian mobile', field: 'Mobile number', bad: '5123456789', good: '9123456780', error: 'Enter a 10-digit mobile number starting with 6–9', rule: 'Pattern [6-9][0-9]{9}' },
  { id: 'regex', label: 'Regular expression', field: 'PIN code', bad: '04110', good: '411001', error: 'PIN code must be 6 digits and cannot start with 0', rule: 'Pattern [1-9][0-9]{5}' },
];

export const PROJECTS: readonly {
  id: string;
  name: string;
  short: string;
  color: string;
  icon: IconName;
  slug: string;
  forms: string[];
  users: number;
  roles: string[];
  schedule: string;
  status: 'Open' | 'Scheduled' | 'Closed';
  stats: [number, number];
}[] = [
  { id: 'intern', name: 'Internship Programme', short: 'Internship', color: '#E50935', icon: 'briefcase', slug: 'internshipprogram', forms: ['Registration 2026', 'Mid-term feedback'], users: 6, roles: ['Project Administrator', 'Reviewer'], schedule: '1 Mar – 30 Apr, IST', status: 'Open', stats: [128, 412] },
  { id: 'scholar', name: 'Scholarship Portal', short: 'Scholarship', color: '#7C3AED', icon: 'award', slug: 'meritscholarship', forms: ['Merit scholarship', 'Renewal'], users: 4, roles: ['Project Administrator', 'Verifier'], schedule: '15 Jun – 31 Jul, IST', status: 'Scheduled', stats: [0, 0] },
  { id: 'admit', name: 'Admission Portal', short: 'Admissions', color: '#0EA5E9', icon: 'graduation', slug: 'admissions2026', forms: ['UG admission', 'PG admission', 'Documents'], users: 9, roles: ['Admissions Officer', 'Counsellor'], schedule: '10 May – 20 Jun, IST', status: 'Open', stats: [342, 980] },
  { id: 'recruit', name: 'Recruitment Portal', short: 'Recruitment', color: '#059669', icon: 'users', slug: 'careers', forms: ['Job application', 'Assessment'], users: 5, roles: ['HR Manager', 'Interviewer'], schedule: 'Always open', status: 'Open', stats: [57, 203] },
  { id: 'train', name: 'Training Programme', short: 'Training', color: '#D97706', icon: 'book', slug: 'skilltraining', forms: ['Enrolment', 'Attendance feedback'], users: 3, roles: ['Coordinator', 'Trainer'], schedule: 'Closed 31 Jan', status: 'Closed', stats: [240, 240] },
  { id: 'feedback', name: 'Feedback Portal', short: 'Feedback', color: '#DB2777', icon: 'chat', slug: 'feedback', forms: ['Event feedback', 'Course survey'], users: 2, roles: ['Project Administrator'], schedule: 'Always open', status: 'Open', stats: [91, 160] },
];

export const CANDIDATE_STEPS = ['Personal', 'Education', 'Documents', 'Review'] as const;
export const CANDIDATE_BEATS: readonly { ms: number; step: number; label: string }[] = [
  { ms: 1500, step: 0, label: 'Open the registration form' },
  { ms: 2300, step: 0, label: 'Fill in personal details' },
  { ms: 1900, step: 1, label: 'Move to the next step' },
  { ms: 2100, step: 1, label: 'Progress is saved — resume link by e-mail' },
  { ms: 2000, step: 1, label: 'Come back later and resume' },
  { ms: 2300, step: 2, label: 'Upload documents' },
  { ms: 2000, step: 3, label: 'Review every answer' },
  { ms: 1200, step: 3, label: 'Submit the application' },
  { ms: 2600, step: 4, label: 'Acknowledgement with an application number' },
];

/* Analytics demo: one local sample dataset; every number, chart and row is computed from it. */
export const PROGRAMMES = ['Summer Internship', 'Merit Scholarship', 'UG Admissions', 'Campus Recruitment', 'Skill Training', 'Alumni Feedback'] as const;
export const CITIES = ['Pune', 'Mumbai', 'Nashik', 'Nagpur', 'Bengaluru', 'Hyderabad', 'Delhi', 'Indore'] as const;
export const FIRST = ['Aarav', 'Diya', 'Kabir', 'Ananya', 'Vihaan', 'Isha', 'Arjun', 'Meera', 'Rohan', 'Saanvi', 'Aditya', 'Kavya', 'Reyansh', 'Tara', 'Neel', 'Riya', 'Siddharth', 'Pooja', 'Yash', 'Nisha'] as const;
export const LAST = ['Sharma', 'Patil', 'Iyer', 'Kulkarni', 'Reddy', 'Deshmukh', 'Nair', 'Joshi', 'Mehta', 'Gupta', 'Rao', 'Pawar', 'Shah', 'Verma'] as const;
export const STATUSES = ['Submitted', 'In progress', 'Not started'] as const;

export const SECURITY_ROLES: readonly { id: string; name: string; text: string; perms: string[] }[] = [
  { id: 'admin', name: 'Project Administrator', text: 'Sees every field, including sensitive ones, and can export.', perms: ['view', 'sensitive', 'edit', 'export', 'audit'] },
  { id: 'reviewer', name: 'Reviewer (custom role)', text: 'Sees the fields the role allows. Sensitive values are masked and some fields are hidden.', perms: ['view'] },
  { id: 'entry', name: 'Data entry (custom role)', text: 'May edit selected fields, cannot export and never sees sensitive values.', perms: ['view', 'edit'] },
];
export const SECURITY_PERMS: readonly { id: string; label: string }[] = [
  { id: 'view', label: 'View applications' },
  { id: 'sensitive', label: 'View sensitive data' },
  { id: 'edit', label: 'Edit answers' },
  { id: 'export', label: 'Export' },
  { id: 'audit', label: 'Activity log' },
];
export const SECURITY_RECORD: readonly { label: string; value: string; masked?: string; sensitive?: boolean; hiddenFor?: string[]; editableFor?: string[] }[] = [
  { label: 'Application no.', value: 'SIP-2026-000128' },
  { label: 'Full name', value: 'Aarav Sharma', editableFor: ['admin', 'entry'] },
  { label: 'Email', value: 'aarav@example.com', editableFor: ['admin', 'entry'] },
  { label: 'ID number', value: '4821 7730 1129', masked: '•••• •••• 1129', sensitive: true },
  { label: 'Date of birth', value: '14/08/2004', masked: '••/••/2004', sensitive: true },
  { label: 'Home address', value: '12, Baner Road, Pune', hiddenFor: ['reviewer'] },
  { label: 'Programme track', value: 'Web development', editableFor: ['admin'] },
];
export const SECURITY_LOG = [
  'Reviewer opened application SIP-2026-000128',
  'Project Administrator exported 120 rows (Excel)',
  'Role “Reviewer” updated: address hidden',
  'Data entry corrected “Full name” on SIP-2026-000131',
  'Two-factor sign-in confirmed for a staff member',
  'Reviewer filtered applications by programme',
];

export const GALLERY: readonly {
  id: string;
  label: string;
  icon: IconName;
  brand: string;
  color: string;
  form: string;
  text: string;
  fields: { label: string; type: IconName }[];
  kpis: [string, string][];
  bars: number[];
}[] = [
  {
    id: 'education', label: 'Education and Admissions', icon: 'graduation', brand: 'Riverside College', color: '#0EA5E9', form: 'UG Admission 2026',
    text: 'Multi-page admission forms with eligibility rules, subject choices from master data and document checklists.',
    fields: [{ label: 'Applicant name', type: 'text' }, { label: 'Stream', type: 'select' }, { label: 'Class XII percentage', type: 'number' }, { label: 'Mark sheets', type: 'upload' }],
    kpis: [['Applications', '980'], ['Eligible', '842'], ['Documents pending', '61']], bars: [42, 58, 66, 74, 61, 88, 93],
  },
  {
    id: 'internship', label: 'Internship Management', icon: 'briefcase', brand: 'Summer Internship', color: '#E50935', form: 'Internship Registration',
    text: 'Track preferences, collect résumés and close registration automatically when the seats are filled.',
    fields: [{ label: 'Full name', type: 'text' }, { label: 'Preferred track', type: 'select' }, { label: 'Available from', type: 'date' }, { label: 'Résumé', type: 'upload' }],
    kpis: [['Registrations', '412'], ['Submitted', '128'], ['Seats left', '72']], bars: [20, 34, 41, 55, 63, 70, 81],
  },
  {
    id: 'scholarship', label: 'Scholarship Programmes', icon: 'award', brand: 'Merit Scholarship', color: '#7C3AED', form: 'Scholarship Application',
    text: 'Income and merit criteria with calculated scores, masked identity numbers and a verifier role.',
    fields: [{ label: 'Annual family income', type: 'number' }, { label: 'Merit score (calculated)', type: 'calc' }, { label: 'ID number (masked)', type: 'lock' }, { label: 'Income certificate', type: 'upload' }],
    kpis: [['Applications', '615'], ['Verified', '402'], ['Shortlisted', '120']], bars: [30, 44, 52, 49, 67, 72, 76],
  },
  {
    id: 'recruitment', label: 'Recruitment', icon: 'users', brand: 'Careers', color: '#059669', form: 'Job Application',
    text: 'Role-specific questions, repeating work-history entries and interviewer access limited to their openings.',
    fields: [{ label: 'Position applied for', type: 'select' }, { label: 'Work history (repeating)', type: 'layers' }, { label: 'Expected salary', type: 'number' }, { label: 'CV', type: 'upload' }],
    kpis: [['Applicants', '203'], ['Screened', '96'], ['Interviews', '24']], bars: [12, 18, 25, 31, 29, 38, 44],
  },
  {
    id: 'training', label: 'Training and Skill Development', icon: 'book', brand: 'Skill Training', color: '#D97706', form: 'Batch Enrolment',
    text: 'Batch and centre choices from master lists, attendance feedback forms and capacity caps per batch.',
    fields: [{ label: 'Trainee name', type: 'text' }, { label: 'Batch', type: 'select' }, { label: 'Centre', type: 'select' }, { label: 'Prior experience', type: 'radio' }],
    kpis: [['Enrolled', '240'], ['Batches', '8'], ['Waitlist', '0']], bars: [60, 64, 70, 72, 75, 80, 80],
  },
  {
    id: 'surveys', label: 'Surveys and Feedback', icon: 'clipboard', brand: 'Feedback', color: '#DB2777', form: 'Course Feedback',
    text: 'Anonymous or identified responses, rating scales and quick dashboards of every answer.',
    fields: [{ label: 'Overall rating', type: 'star' }, { label: 'What worked well?', type: 'textarea' }, { label: 'Would you recommend us?', type: 'radio' }, { label: 'Topics for next time', type: 'checkbox' }],
    kpis: [['Responses', '160'], ['Average rating', '4.4'], ['Comments', '87']], bars: [8, 14, 22, 35, 48, 52, 60],
  },
  {
    id: 'events', label: 'Event Registration', icon: 'ticket', brand: 'Tech Summit', color: '#0B1020', form: 'Delegate Registration',
    text: 'Session choices, a cap on seats, a closing time in your time zone and a printable acknowledgement.',
    fields: [{ label: 'Delegate name', type: 'text' }, { label: 'Sessions', type: 'checkbox' }, { label: 'Organisation', type: 'text' }, { label: 'Dietary preference', type: 'radio' }],
    kpis: [['Registered', '350'], ['Seats left', '50'], ['Sessions', '12']], bars: [25, 40, 52, 66, 79, 90, 100],
  },
];

export const COMPARISON = {
  before: ['Multiple spreadsheets', 'Manual data collection', 'Repeated follow-ups', 'Scattered documents', 'Manual reporting'],
  after: ['Centralised application management', 'Configurable forms', 'Built-in validation', 'Organised submissions', 'Dynamic dashboards', 'Configurable exports'],
};

export const FAQ: readonly { q: string; a: string }[] = [
  {
    q: 'Do I need coding knowledge to create a form?',
    a: 'No. Forms are built by adding fields to pages and sections and choosing their settings. Validation, conditions and calculations are set from menus; a regular expression is only needed if you want a custom pattern, and the builder checks it for you.',
  },
  {
    q: 'Can I create multiple projects?',
    a: 'Yes. Every programme runs in its own project with its own forms, staff, roles, branding, website and data. Projects are created by the platform administrator, and a staff member who works on several projects chooses one after signing in.',
  },
  {
    q: 'Can each project have its own branding?',
    a: 'Yes. Each project has its own logo, colours and form appearance, and can publish its own public website at its address, for example /internshipprogram.',
  },
  {
    q: 'Can I configure registration opening and closing dates?',
    a: 'Yes. Every form has opening and closing times in the project’s time zone. You can also pause or close a form at any time and show your own pause or maintenance message.',
  },
  {
    q: 'Can I limit the number of applications?',
    a: 'Yes. A hard cap closes the form once it is reached. A target is a goal shown on the dashboard and never closes the form.',
  },
  {
    q: 'Can candidates save and resume applications?',
    a: 'Yes. Answers are saved as the candidate types, and they can ask for a resume link by e-mail to continue later, on any device, until the form closes.',
  },
  {
    q: 'Can I configure custom field validations?',
    a: 'Yes. Required fields, lengths, number and date ranges, e-mail, phone and web-address formats, unique answers, and your own patterns (regular expressions) — every rule is checked in the browser and again on the server.',
  },
  {
    q: 'Can I collect documents?',
    a: 'Yes. File, image and signature fields accept uploads, with the file types, the number of files and the maximum size you choose for each field.',
  },
  {
    q: 'Can I manage staff permissions?',
    a: 'Yes. Built-in and custom roles decide what each staff member can see and do: which forms and records, each field’s access (edit, view, masked or hidden), whether sensitive values are shown and whether they can export. Every action is recorded in the activity log.',
  },
  {
    q: 'Can I export application data?',
    a: 'Yes. Applications export to Excel, CSV and PDF with the columns and filters you choose. Exports follow the staff member’s role: hidden fields are left out and masked fields stay masked.',
  },
  {
    q: 'Can I create multi-page forms?',
    a: 'Yes. A form can have several pages, each with sections. Candidates move through the pages step by step, see their progress and review their answers before submitting.',
  },
  {
    q: 'Can I configure conditional fields?',
    a: 'Yes. Fields, sections and pages can be shown only when earlier answers meet your conditions, and calculated fields work out values such as totals or scores automatically.',
  },
];
