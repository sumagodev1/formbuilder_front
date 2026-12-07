import { fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api';
import { moved, shifted, useDragSort } from '../src/components/DragSort';
import { FONT_FAMILY, loadFont } from '../src/components/fonts';
import { Markdown } from '../src/components/Markdown';
import { checkAnswers, type AnswerValue, type Answers, type FormSchema } from '../src/engine';
import { FormRenderer } from '../src/forms/FormRenderer';
import { copySections } from '../src/manage/Builder';
import { checkSite, defaultSite, newSection, videoOf } from '../src/engine';
import { Site } from '../src/website/Site';
import { lookClass, lookOf, lookStyle } from '../src/public/look';
import { cleanReminderDays, featureOf, PLAN_FEATURES, PLAN_STATUSES, planStatusLabel, priceLabel } from '../src/engine';
import { ActiveSwitch } from '../src/super-admin/Plans';
import { durationText, FeatureList, limitText, UsageMeter } from '../src/components/plan-ui';
import { navVisible, SECTIONS } from '../src/manage/Layout';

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

describe('one font everywhere', () => {
  it('is Montserrat, loaded once per document, with a Devanagari fallback', () => {
    expect(loadFont()).toBe(FONT_FAMILY);
    loadFont();
    const links = document.querySelectorAll<HTMLLinkElement>('link#font-montserrat');
    expect(links).toHaveLength(1);
    expect(links[0]!.href).toContain('https://fonts.googleapis.com/css2?family=Montserrat');
    expect(FONT_FAMILY.startsWith("'Montserrat', 'Noto Sans Devanagari'")).toBe(true);
    /* The page loads it too, and the stylesheet uses it for everything (codes and the rich text editor included). */
    expect(readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')).toContain('id="font-montserrat"');
    const css = readFileSync(path.join(__dirname, '..', 'src', 'styles.css'), 'utf8');
    expect(css).toMatch(/--font: 'Montserrat'/);
    expect(css).toMatch(/--ck-content-font-family: var\(--font\)/);
  });

  it('applies to public forms and project websites, whatever font a project chose earlier', () => {
    const style = lookStyle({ font: 'playfair-display' } as never, lookOf({} as never));
    expect(style.fontFamily).toBe(FONT_FAMILY);
    const site = defaultSite('Internship Program');
    expect(site.theme.headingFont).toBe('montserrat');
    site.theme = { ...site.theme, headingFont: 'merriweather', bodyFont: 'poppins' };
    const ctx = { projectSlug: 'p', projectName: 'Internship Program', defaultForm: null, forms: [] };
    const { container } = render(<Site site={site} ctx={ctx} />);
    const root = container.querySelector<HTMLElement>('.ws')!;
    expect(root.style.getPropertyValue('--ws-font-body')).toBe(FONT_FAMILY);
    expect(root.style.getPropertyValue('--ws-font-heading')).toBe(FONT_FAMILY);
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

describe('drag and drop to reorder', () => {
  function Lists({ start }: { start: string[][] }) {
    const [lists, setLists] = useState(start);
    const drag = useDragSort((from, to, fromList, toList) =>
      setLists((ls) => {
        const next = ls.map((l) => [...l]);
        const [x] = next[fromList]!.splice(from, 1);
        next[toList]!.splice(to, 0, x!);
        return next;
      }),
    );
    return (
      <>
        {lists.map((l, li) => (
          <ol key={li} data-testid={`list-${li}`} {...drag.zone(li, l.length)}>
            {l.map((x, i) => (
              <li key={x} {...drag.row(i, li)} {...drag.handle(i, li)}>
                {x}
              </li>
            ))}
          </ol>
        ))}
      </>
    );
  }
  const texts = (li: number) => within(screen.getByTestId(`list-${li}`)).queryAllByRole('listitem').map((x) => x.textContent);
  const dataTransfer = () => ({ setData: () => undefined, effectAllowed: '', dropEffect: '' });
  const dragTo = (from: string, to: HTMLElement) => {
    const dt = dataTransfer();
    fireEvent.dragStart(screen.getByText(from), { dataTransfer: dt });
    fireEvent.dragOver(to, { dataTransfer: dt });
    fireEvent.drop(to, { dataTransfer: dt });
    fireEvent.dragEnd(screen.getByText(from), { dataTransfer: dt });
  };

  it('moves an item before the one it is dropped on, down or up the list', () => {
    render(<Lists start={[['A', 'B', 'C', 'D']]} />);
    dragTo('A', screen.getByText('C'));
    expect(texts(0)).toEqual(['B', 'A', 'C', 'D']);
    dragTo('D', screen.getByText('B'));
    expect(texts(0)).toEqual(['D', 'B', 'A', 'C']);
    /* Onto itself: nothing moves. */
    dragTo('B', screen.getByText('B'));
    expect(texts(0)).toEqual(['D', 'B', 'A', 'C']);
  });

  it('moves between lists, and to the end of a list (or into an empty one)', () => {
    render(<Lists start={[['A', 'B'], ['C'], []]} />);
    dragTo('A', screen.getByText('C'));
    expect(texts(0)).toEqual(['B']);
    expect(texts(1)).toEqual(['A', 'C']);
    dragTo('B', screen.getByTestId('list-2'));
    expect(texts(0)).toEqual([]);
    expect(texts(2)).toEqual(['B']);
    dragTo('A', screen.getByTestId('list-1'));
    expect(texts(1)).toEqual(['C', 'A']);
  });

  it('keeps track of where every other item goes', () => {
    expect(moved(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moved(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect([0, 1, 2, 3].map((i) => shifted(i, 0, 2))).toEqual([2, 0, 1, 3]);
    expect([0, 1, 2, 3].map((i) => shifted(i, 3, 1))).toEqual([0, 2, 3, 1]);
  });
});

describe('subscription plans', () => {
  const all = Object.fromEntries(PLAN_FEATURES.map((f) => [f.key, true]));
  const links = (plan: { id: string; name: string; features: Record<string, boolean> } | null) =>
    SECTIONS.flatMap((s) => s.items)
      .filter((i) => navVisible(i, plan, () => true))
      .map((i) => i.label);

  it('the sidebar hides the modules a plan leaves out, and shows the subscription only with a plan', () => {
    expect(links(null)).toContain('Website');
    expect(links(null)).not.toContain('Subscription');
    const basic = links({ id: 'b', name: 'Basic', features: { ...all, website: false } });
    expect(basic).not.toContain('Website');
    expect(basic).toContain('Subscription');
    expect(basic).toContain('Forms');
  });

  it('every page of the workspace sidebar is a module of the plans, with the same name and section', () => {
    const items = SECTIONS.flatMap((s) => s.items.map((i) => ({ ...i, section: s.title }))).filter((i) => !i.withPlan);
    expect(items.map((i) => i.feature)).toEqual(PLAN_FEATURES.map((f) => f.key));
    for (const i of items) expect(featureOf(i.feature!)).toMatchObject({ label: i.label, section: i.section });
    /* A plan without a module hides its page; Applications, Forms and Settings stay whatever the plan says. */
    for (const f of PLAN_FEATURES) {
      const shown = links({ id: 'p', name: 'Plan', features: { ...all, [f.key]: false } });
      expect(shown.includes(f.label)).toBe(!!f.always);
    }
  });

  it('shows prices, durations, limits and usage as people read them', () => {
    expect(priceLabel(4999, 'INR', 'YEARLY')).toBe('₹4,999 / yearly');
    expect(priceLabel(0, 'INR', 'MONTHLY')).toBe('Free');
    expect(priceLabel(null, 'INR', 'YEARLY')).toBe('Price on request');
    expect(durationText(365)).toBe('365 days (1 year)');
    expect(durationText(null)).toBe('Never expires');
    expect(limitText(null, 'maxUsers')).toBe('Unlimited');
    expect(limitText(1500, 'maxStorageMb')).toBe('1,500 MB');
    expect(cleanReminderDays([1, 30, 7, 7, 0, 400])).toEqual([30, 7, 1]);
    render(
      <>
        <UsageMeter u={{ key: 'maxUsers', label: 'Max users', noun: 'active members', limit: 10, own: null, plan: 10, used: 9 }} />
        <FeatureList features={{ ...all, reports: false }} />
      </>,
    );
    expect(screen.getByText('Users', { selector: '.usage-label' })).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('90');
    expect(screen.getByRole('progressbar').closest('.usage')!.className).toContain('high');
    expect(screen.getByText('Reports & analytics').closest('li')!.className).toBe('off');
  });

  it('activates and deactivates a plan with a switch that says its state', () => {
    function Harness() {
      const [on, setOn] = useState(true);
      return <ActiveSwitch on={on} name="Basic" onChange={setOn} />;
    }
    render(<Harness />);
    const sw = screen.getByRole('switch', { name: 'Basic: active' });
    expect(sw.getAttribute('aria-checked')).toBe('true');
    expect(sw.textContent).toBe('Active');
    fireEvent.click(sw);
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(sw.textContent).toBe('Inactive');
    expect(PLAN_STATUSES.map((s) => planStatusLabel(s.value))).toEqual(['Active', 'Inactive', 'Cancelled']);
  });
});
