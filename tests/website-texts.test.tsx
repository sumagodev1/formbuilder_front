import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { checkSite, defaultSite, newSection } from '../src/engine';
import { Site } from '../src/website/Site';

/* Section descriptions and footer texts are rich texts from the text editor, like subtitles. */
const ctx = { projectSlug: 'p', projectName: 'P', defaultForm: 'apply', forms: [{ slug: 'apply', name: 'Apply', authMode: 'ANONYMOUS', open: true }] };

describe('website: descriptions and texts from the text editor', () => {
  it('shows their formatting, older plain texts as before, and never puts a paragraph inside a paragraph', () => {
    const site = defaultSite('Texts');
    const hero = site.sections[0]!;
    hero.content.tagline = '<p>Free <strong>for all</strong></p>';
    hero.content.note = 'Seats are limited';
    hero.content.card = { ...(hero.content.card as Record<string, unknown>), items: [{ icon: 'check', text: '<p><em>Certificate</em></p>' }] };
    const steps = site.sections.find((s) => s.type === 'steps')!;
    steps.content.cta = { enabled: true, title: 'Ready?', text: '<p>Apply <u>today</u></p>', buttons: [] };
    const video = newSection('video', { ids: site.sections.map((x) => x.id), anchors: site.sections.map((x) => x.anchor) });
    video.content = { ...video.content, url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', caption: '<p>Our <strong>campus</strong></p>' };
    site.sections.push(video);
    site.footer.ctaText = '<p>Questions? <a href="mailto:help@example.org">Write to us</a></p>';
    site.footer.note = '<p>Made with <em>care</em></p>';
    expect(checkSite(site)).toEqual([]);

    const { container } = render(<Site site={site} ctx={ctx} />);
    expect(container.querySelector('.ws-tagline strong')?.textContent).toBe('for all');
    expect(container.querySelector('.ws-hero-note')).toHaveTextContent('Seats are limited');
    expect(container.querySelector('.ws-snap-list em')?.textContent).toBe('Certificate');
    const strip = container.querySelector('.ws-cta-inline')!;
    expect(strip.querySelector('.ws-cta-inline-title')?.textContent).toBe('Ready?');
    expect(strip.querySelector('.ws-cta-inline-sub u')?.textContent).toBe('today');
    expect(container.querySelector('.ws-video figcaption strong')?.textContent).toBe('campus');
    /* Attributes take the words only. */
    expect(screen.getByRole('button', { name: 'Play the video: Our campus' })).toBeInTheDocument();
    expect(container.querySelector('.ws-footer a[href="mailto:help@example.org"]')?.textContent).toBe('Write to us');
    expect(container.querySelector('.ws-footer-bottom em')?.textContent).toBe('care');
    expect(container.querySelector('p p, p div, p ul')).toBeNull();
  });
});
