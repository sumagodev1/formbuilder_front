import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LandingPage from '../src/landing/LandingPage';
import { FAQ } from '../src/landing/content';

/*
 * The public homepage at /. jsdom has no IntersectionObserver or matchMedia, so every section counts as on screen
 * and motion is not reduced: the demonstrations run on fake timers here.
 */
const renderPage = async () => {
  const view = render(
    <MemoryRouter initialEntries={['/']}>
      <LandingPage />
    </MemoryRouter>,
  );
  /* The part below the hero is its own lazily loaded chunk. */
  expect(await screen.findByRole('heading', { name: 'Questions, answered.' }, { timeout: 5000 })).toBeInTheDocument();
  return view;
};

describe('the public homepage', () => {
  let fetchSpy: { mockRestore: () => void; mock: { calls: unknown[] } };
  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, 'fetch');
  });
  afterEach(() => {
    fetchSpy.mockRestore();
    document.getElementById('lp-font-manrope')?.remove();
  });

  it('shows the hero, every section of the navigation and only working links', async () => {
    const { container } = await renderPage();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Build Forms\.\s*Manage Applications\.\s*Simplify Every Programme\./);

    /* Every staff sign-in link goes to the existing staff sign-in page. */
    const signIns = screen.getAllByRole('link', { name: /sign in/i });
    expect(signIns.length).toBeGreaterThanOrEqual(3);
    for (const a of signIns) expect(a).toHaveAttribute('href', '/manage/login');

    /* Each in-page link has a section to go to. */
    for (const a of Array.from(container.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'))) {
      const id = a.getAttribute('href')!.slice(1);
      expect(document.getElementById(id), `#${id}`).not.toBeNull();
    }
    for (const id of ['features', 'how-it-works', 'use-cases', 'demo', 'faq']) expect(document.getElementById(id)).not.toBeNull();

    /* Only one h1, and the font is added for this page only. */
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(document.getElementById('lp-font-manrope')).not.toBeNull();
  });

  it('answers every question in an accordion, one open at a time', async () => {
    await renderPage();
    const faq = document.getElementById('faq')!;
    const buttons = within(faq).getAllByRole('button');
    expect(buttons).toHaveLength(FAQ.length);
    expect(buttons[0]).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(buttons[3]!);
    expect(buttons[3]).toHaveAttribute('aria-expanded', 'true');
    expect(buttons[0]).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(buttons[3]!);
    expect(buttons[3]).toHaveAttribute('aria-expanded', 'false');
  });

  it('lets a visitor add, configure and check a field in the playground without sending anything', async () => {
    await renderPage();
    const demo = document.getElementById('demo')!;
    const fields = () => demo.querySelectorAll('.lp-pg-field').length;
    const before = fields();

    fireEvent.click(within(demo).getByRole('button', { name: /Add Mobile Number/i }));
    expect(fields()).toBe(before + 1);
    /* The visitor took over: the automatic demonstration stops. */
    expect(within(demo).getByText(/Your turn/)).toBeInTheDocument();

    /* The new field is selected: its settings offer mobile number validation. */
    fireEvent.change(within(demo).getByLabelText('Validation'), { target: { value: 'mobile' } });
    fireEvent.click(within(demo).getByRole('switch', { name: 'Required' }));

    /* The live preview checks answers with the platform's own rules. */
    fireEvent.click(within(demo).getByRole('button', { name: 'Live preview' }));
    const phone = within(demo).getByRole('textbox', { name: /^Mobile number/ });
    fireEvent.change(phone, { target: { value: '1234567890' } });
    fireEvent.click(within(demo).getByRole('button', { name: 'Check my answers' }));
    expect(within(demo).getByText(/10-digit mobile number starting with 6–9/)).toBeInTheDocument();
    fireEvent.change(phone, { target: { value: '9876543210' } });
    fireEvent.click(within(demo).getByRole('button', { name: 'Check my answers' }));
    expect(within(demo).queryByText(/10-digit mobile number starting with 6–9/)).toBeNull();

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('runs its demonstrations on a loop, with a pause for the hero demonstration', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { container } = await renderPage();
      const hero = container.querySelector<HTMLElement>('.lp-demo')!;
      const first = hero.dataset.scene;
      /* One beat per act: React schedules the next beat's timer after each update. */
      const run = async (ms: number) => {
        for (let t = 0; t < ms; t += 250) {
          await act(async () => {
            vi.advanceTimersByTime(250);
          });
        }
      };
      await run(9000);
      expect(hero.dataset.scene).not.toBe(first);

      /* No page-wide pause button: the page always animates. */
      expect(screen.queryByRole('button', { name: /animations/i })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Pause the product demonstration' }));
      const held = hero.dataset.scene;
      await run(12000);
      expect(hero.dataset.scene).toBe(held);
      fireEvent.click(screen.getByRole('button', { name: 'Play the product demonstration' }));
      await run(9000);
      expect(hero.dataset.scene).not.toBe(held);
    } finally {
      vi.useRealTimers();
    }
  });
});
