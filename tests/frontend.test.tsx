import { fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api';
import { brandFont } from '../src/components/fonts';
import { Markdown } from '../src/components/Markdown';
import { checkAnswers, type AnswerValue, type Answers, type FormSchema } from '../src/engine';
import { FormRenderer } from '../src/forms/FormRenderer';
import { copySections } from '../src/manage/Builder';
import { checkSite, defaultSite, newSection, videoOf } from '../src/engine';
import { Site } from '../src/website/Site';
import { lookClass, lookOf, lookStyle } from '../src/public/look';

const schema: FormSchema = {
  schemaVersion: 1,
  pages: [
    {
      id: 'p1',
      title: 'About you',
      sections: [
        {
          id: 's1',
          fields: [
            { id: 'a', key: 'full_name', type: 'text', label: 'Full name', required: true },
            { id: 'b', key: 'employed', type: 'radio', label: 'Employed?', options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] },
            { id: 'c', key: 'employer', type: 'text', label: 'Employer', visibleWhen: { field: 'employed', op: 'eq', value: 'yes' }, requiredWhen: { field: 'employed', op: 'eq', value: 'yes' } },
            { id: 'd', key: 'tech', type: 'select', label: 'Technology', optionsSource: { type: 'master', listId: 'L1' } },
            { id: 'e', key: 'intro', type: 'paragraph', label: 'Intro', content: 'Read **carefully** <script>alert(1)</script>' },
          ],
        },
      ],
    },
  ],
};
const masters = { L1: [{ code: 'JAVA', label: 'Java', parentCode: null, active: true }, { code: 'COBOL', label: 'COBOL', parentCode: null, active: false }] };

function Harness() {
  const [answers, setAnswers] = useState<Answers>({});
  return (
    <FormRenderer
      schema={schema}
      masters={masters}
      answers={answers}
      errors={{}}
      today="2026-11-28"
      pageId="p1"
      onChange={(k: string, v: AnswerValue) => setAnswers((a) => ({ ...a, [k]: v }))}
    />
  );
}

describe('form renderer', () => {
  it('shows a conditional field only when its condition holds, and marks it required then', () => {
    render(<Harness />);
    expect(screen.queryByLabelText(/Employer/)).toBeNull();
    fireEvent.click(screen.getByLabelText('Yes'));
    const employer = screen.getByLabelText(/Employer/);
    expect(employer).toBeInTheDocument();
    expect(employer).toHaveAttribute('aria-required', 'true');
    fireEvent.click(screen.getByLabelText('No'));
    expect(screen.queryByLabelText(/Employer/)).toBeNull();
  });

  it('offers only active master items for a new answer', () => {
    render(<Harness />);
    const select = screen.getByLabelText(/Technology/) as HTMLSelectElement;
    const options = [...select.options].map((o) => o.textContent);
    expect(options).toContain('Java');
    expect(options).not.toContain('COBOL');
  });

  it('renders administrator text as safe Markdown, never as HTML', () => {
    const { container } = render(<Harness />);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('strong')?.textContent).toBe('carefully');
    expect(container.textContent).toContain('<script>alert(1)</script>');
  });
});

describe('markdown', () => {
  it('allows only http(s) and mailto links', () => {
    const { container } = render(<Markdown text={'[ok](https://example.test) [bad](javascript:alert(1))'} />);
    const links = [...container.querySelectorAll('a')];
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', 'https://example.test');
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer');
  });
});

describe('shared engine', () => {
  it('validates on the client exactly like the server (same module)', () => {
    const r = checkAnswers(schema, {}, { ctx: { today: '2026-11-28', masters }, stored: { employed: 'yes' }, scope: { kind: 'all' } });
    expect(r.errors.full_name).toMatch(/required/);
    expect(r.errors.employer).toMatch(/required/);
  });

  it('is an unchanged copy of the backend engine', () => {
    const backend = path.resolve(__dirname, '..', '..', 'ipp_backend', 'src', 'engine');
    const frontend = path.resolve(__dirname, '..', 'src', 'engine');
    let files: string[] = [];
    try {
      files = readdirSync(backend).filter((f) => f.endsWith('.ts'));
    } catch {
      return; /* the backend is not checked out next to the frontend (CI of the frontend alone) */
    }
    for (const f of files) {
      const own = readFileSync(path.join(frontend, f), 'utf8').replace(/\r\n/g, '\n');
      const theirs = readFileSync(path.join(backend, f), 'utf8').replace(/\r\n/g, '\n');
      expect(own.endsWith(theirs), `${f} differs: run npm run engine:sync in ipp_backend`).toBe(true);
    }
  });
});

describe('api errors', () => {
  it('maps field errors to bare names', () => {
    const e = new ApiError('Validation failed', 422, 'VALIDATION_ERROR', [
      { field: 'answers.email', message: 'Invalid' },
      { field: 'body.name', message: 'Required' },
    ]);
    expect(e.fields()).toEqual({ email: 'Invalid', name: 'Required' });
  });
});

describe('branding fonts', () => {
  it('loads an allowed font once and ignores anything else', () => {
    expect(brandFont('open-sans')).toBe("'Open Sans', sans-serif");
    brandFont('open-sans');
    const links = document.querySelectorAll<HTMLLinkElement>('link#font-open-sans');
    expect(links).toHaveLength(1);
    expect(links[0].href).toContain('https://fonts.googleapis.com/css2?family=Open+Sans');
    expect(brandFont('system')).toBeUndefined();
    expect(brandFont('evil.com/x')).toBeUndefined();
    expect(brandFont(null)).toBeUndefined();
  });
});

describe('builder duplication', () => {
  it('gives copies new keys and points rules inside the copy at the copies', () => {
    const page = schema.pages[0]!;
    const taken = new Set(['full_name', 'employed', 'employer', 'tech', 'intro', 'outside']);
    const extraCondition = { field: 'employed', op: 'eq' as const, value: 'yes' };
    const [copy] = copySections(page.sections, taken, [extraCondition]);
    const keys = copy!.fields.map((f) => f.key);
    expect(keys).toEqual(['full_name_copy', 'employed_copy', 'employer_copy', 'tech_copy', 'intro_copy']);
    expect(copy!.id).not.toBe(page.sections[0]!.id);
    const employer = copy!.fields.find((f) => f.key === 'employer_copy')!;
    expect(employer.visibleWhen).toEqual({ field: 'employed_copy', op: 'eq', value: 'yes' });
    expect(employer.requiredWhen).toEqual({ field: 'employed_copy', op: 'eq', value: 'yes' });
    expect(extraCondition.field).toBe('employed_copy');
    /* The original is untouched. */
    expect(page.sections[0]!.fields[2]!.visibleWhen).toEqual({ field: 'employed', op: 'eq', value: 'yes' });
    const again = copySections([{ id: 's', fields: [{ id: 'x', key: 'n', type: 'number', label: 'N', visibleWhen: { field: 'outside', op: 'eq', value: 1 } }] }], new Set(['n', 'n_copy']));
    expect(again[0]!.fields[0]!.key).toBe('n_copy_2');
    expect(again[0]!.fields[0]!.visibleWhen).toEqual({ field: 'outside', op: 'eq', value: 1 });
  });
});

describe('project website', () => {
  const ctx = {
    projectSlug: 'internshipprogram',
    projectName: 'Internship Program',
    defaultForm: 'apply',
    forms: [
      { slug: 'apply', name: 'Apply', authMode: 'ACCOUNT', open: true },
      { slug: 'old', name: 'Old round', authMode: 'ANONYMOUS', open: false },
    ],
  };

  it('renders the enabled sections, the menu and buttons that lead to the right form screens', () => {
    const site = defaultSite('Internship Program');
    expect(checkSite(site)).toEqual([]);
    site.sections.find((s) => s.type === 'faq')!.enabled = false;
    const hero = site.sections[0]!;
    hero.content.body = 'Read **carefully** <img src=x onerror=alert(1)>';
    hero.content.buttons = [
      { label: 'Register here', action: 'register', variant: 'primary', form: null, section: null, url: null },
      { label: 'Old round', action: 'apply', variant: 'secondary', form: 'old', section: null, url: null },
      { label: 'Sneaky', action: 'url', variant: 'outline', form: null, section: null, url: 'javascript:alert(1)' },
      { label: 'Eligibility', action: 'section', variant: 'outline', form: null, section: 'eligibility', url: null },
    ];
    const { container } = render(<Site site={site} ctx={ctx} />);
    expect(container.querySelector('#faqs')).toBeNull();
    expect(container.querySelector('#eligibility')).not.toBeNull();
    expect(screen.getAllByRole('link', { name: /Register here/ })[0]).toHaveAttribute('href', '/internshipprogram/apply#register');
    expect(screen.getAllByRole('link', { name: /Login/ })[0]).toHaveAttribute('href', '/internshipprogram/apply#login');
    expect(screen.getByText('Old round').closest('.ws-btn-closed')).not.toBeNull();
    expect(screen.queryByText('Sneaky')).toBeNull();
    expect(screen.getAllByRole('link', { name: 'Eligibility' }).map((a) => a.getAttribute('href'))).toContain('#eligibility');
    expect(container.querySelector('.ws-desc img')).toBeNull();
    expect(container.querySelector('.ws-desc strong')?.textContent).toBe('carefully');
    const nav = within(container.querySelector('nav.ws-nav')! as HTMLElement).getAllByRole('link').map((a) => a.textContent);
    expect(nav).toContain('About');
    expect(nav).not.toContain('FAQs');
  });

  it('refuses anything the catalogue does not describe', () => {
    const site = defaultSite('X') as unknown as Record<string, unknown>;
    (site.theme as Record<string, unknown>).primary = 'url(javascript:alert(1))';
    (site as { sections: { content: Record<string, unknown> }[] }).sections[0]!.content.script = '<script>';
    const issues = checkSite(site).map((i) => i.path);
    expect(issues).toEqual(expect.arrayContaining(['theme.primary', 'sections.0.content.script']));
  });
});

describe('form appearance', () => {
  it('fills defaults, honours the settings and never uses a banner that is not there', () => {
    const plain = lookOf({});
    expect(lookClass(plain)).toBe('pub pub-layout-card pub-head-gradient pub-pattern-dots pub-fields-outlined pub-choices-cards pub-btn-rounded pub-steps-numbered');
    expect(plain.showProgress).toBe(true);
    expect(lookOf({ headerStyle: 'image' }).headerStyle).toBe('gradient');
    expect(lookOf({ headerStyle: 'image', bannerAssetId: 'b' }).headerStyle).toBe('image');
    const look = lookOf({ layout: 'split', fieldStyle: 'underlined', buttonShape: 'pill', radius: 0, showProgress: false, estimatedMinutes: 8 });
    expect(lookClass(look)).toContain('pub-layout-split');
    expect(lookClass(look)).toContain('pub-fields-underlined');
    expect(look.radius).toBe(0);
    expect(look.showProgress).toBe(false);
    const style = lookStyle({ primaryColor: '#0f766e', headerTextColor: '#111111' }, look) as Record<string, string>;
    expect(style['--primary']).toBe('#0f766e');
    expect(style['--button']).toBe('#0f766e');
    expect(style['--pub-head-text']).toBe('#111111');
    expect(style['--pub-btn-radius']).toBe('999px');
    expect(style['--pub-radius']).toBe('0px');
  });
});

describe('website: newer sections', () => {
  it('counts down to a form\'s closing time, shows live numbers and the announcement, and reads video addresses safely', () => {
    const closes = new Date(Date.now() + 3 * 86_400_000 + 3_600_000).toISOString();
    const ctx = { projectSlug: 'p', projectName: 'P', defaultForm: 'apply', forms: [{ slug: 'apply', name: 'Apply', authMode: 'ANONYMOUS', open: true, closesAt: closes, submitted: 1234, cap: 2000, target: 1500 }] };
    const site = defaultSite('P');
    site.sections = [site.sections[0]!];
    const taken = { ids: ['hero'], anchors: ['home'] };
    const cd = newSection('countdown', taken);
    const live = newSection('liveStats', { ids: ['hero', cd.id], anchors: ['home', cd.anchor] });
    live.content.items = [
      { icon: 'users', metric: 'submitted', form: '', label: 'Received' },
      { icon: 'target', metric: 'seatsLeft', form: '', label: 'Seats left' },
      { icon: 'clock', metric: 'daysLeft', form: 'apply', label: 'Days left' },
      { icon: 'star', metric: 'submitted', form: 'nosuchform', label: 'Never shown' },
    ];
    site.sections.push(cd, live);
    site.announcement = { enabled: true, text: 'Last date: **30 December**', buttons: [], dismissible: true };
    expect(checkSite(site)).toEqual([]);
    const { container } = render(<Site site={site} ctx={ctx} />);
    expect(container.querySelectorAll('.ws-count-box')).toHaveLength(4);
    expect(container.querySelector('.ws-count-box strong')?.textContent).toBe('03');
    expect([...container.querySelectorAll('.ws-live .ws-stat-val')].map((x) => x.textContent)).toEqual(['1,234', '766', '4']);
    expect(screen.queryByText('Never shown')).toBeNull();
    expect(container.querySelector('.ws-announce strong')?.textContent).toBe('30 December');
    fireEvent.click(screen.getByRole('button', { name: 'Close the announcement' }));
    expect(container.querySelector('.ws-announce')).toBeNull();
    expect(videoOf('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual({ provider: 'youtube', id: 'dQw4w9WgXcQ' });
    expect(videoOf('https://youtu.be/dQw4w9WgXcQ')?.id).toBe('dQw4w9WgXcQ');
    expect(videoOf('https://vimeo.com/123456789')).toEqual({ provider: 'vimeo', id: '123456789' });
    expect(videoOf('https://evil.example/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(videoOf('javascript:alert(1)')).toBeNull();
  });
});

describe('website: rich texts from the text editor', () => {
  const ctx = { projectSlug: 'p', projectName: 'P', defaultForm: 'apply', forms: [{ slug: 'apply', name: 'Apply', authMode: 'ANONYMOUS', open: true }] };
  const ASSET = '0b0f4a3e-2a1b-4c3d-9e8f-123456789abc';

  it('shows the editor formatting and drops anything unsafe, even if it was stored', () => {
    const site = defaultSite('Rich');
    const s = newSection('customContent', { ids: site.sections.map((x) => x.id), anchors: site.sections.map((x) => x.anchor) });
    s.content.body =
      '<h3 class="ws-al-center evil">Heading</h3><p>Text <strong>bold</strong> <span style="color:#ff0000;position:fixed">red</span> <mark class="marker-yellow">marked</mark>' +
      ' <a href="https://example.org">out</a> <a href="#faqs">in</a> <a href="javascript:alert(1)">bad</a></p>' +
      `<figure class="image image_resized" style="width:50%"><img src="/api/v1/assets/${ASSET}" alt="Lab" width="640" height="360" onerror="alert(1)"></figure>` +
      '<img src="https://evil.example/x.png"><figure class="table"><table><tbody><tr><td colspan="2" onclick="x()">cell</td></tr></tbody></table></figure>' +
      '<script>alert(1)</script><iframe src="https://x"></iframe><p onmouseover="x()">end</p>';
    s.content.layout = 'two';
    s.content.body2 = '<ul><li>second column</li></ul>';
    site.sections.push(s);
    expect(checkSite(site)).toEqual([]);
    const { container } = render(<Site site={site} ctx={ctx} />);
    const box = container.querySelector('#custom-content')!;
    expect(box.querySelector('.ws-custom-two')).not.toBeNull();
    const html = box.innerHTML;
    expect(html).not.toMatch(/<script|<iframe|onerror|onclick|onmouseover|javascript:|position:fixed|evil/);
    expect(box.querySelector('h3.ws-al-center')?.textContent).toBe('Heading');
    expect(box.querySelector('span[style]')?.getAttribute('style')).toBe('color:#ff0000');
    expect(box.querySelector('mark.marker-yellow')).not.toBeNull();
    expect(box.querySelector('a[href="https://example.org"]')).toHaveAttribute('rel', 'noopener noreferrer');
    expect(box.querySelector('a[href="#faqs"]')).not.toHaveAttribute('target');
    expect([...box.querySelectorAll('img')].map((i) => i.getAttribute('src'))).toEqual([`/api/v1/assets/${ASSET}`]);
    expect(box.querySelector('img')).toHaveAttribute('width', '640');
    expect(box.querySelector('td')).toHaveAttribute('colspan', '2');
    expect(screen.getByText('second column')).toBeInTheDocument();
  });

  it('keeps older Markdown texts and rich texts side by side', () => {
    const site = defaultSite('Mixed');
    site.sections[1]!.content.lead = 'Old **markdown** lead';
    site.sections[1]!.content.body = '<p>New <em>editor</em> text</p>';
    site.footer.description = '<p>Footer <strong>rich</strong></p>';
    site.announcement = { enabled: true, text: 'Old **announcement**', buttons: [], dismissible: false };
    const { container } = render(<Site site={site} ctx={ctx} />);
    const about = container.querySelector('#about')!;
    expect(about.querySelector('.ws-lead strong')?.textContent).toBe('markdown');
    expect(about.querySelector('.ws-html em')?.textContent).toBe('editor');
    expect(container.querySelector('.ws-footer strong')?.textContent).toBe('rich');
    expect(container.querySelector('.ws-announce strong')?.textContent).toBe('announcement');
  });
});
