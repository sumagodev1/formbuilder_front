import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Description, descriptionText } from '../src/components/Description';
import { DescriptionField } from '../src/components/DescriptionField';
import { linkPieces } from '../src/components/linkify';
import { Markdown } from '../src/components/Markdown';

/*
 * Descriptions: formatted text from the description editor, shown cleaned, with typed addresses as links that open in a
 * new tab; older plain or Markdown descriptions keep working and get their addresses linked too.
 */
const links = (text: string) => linkPieces(text).filter((p) => p.href).map((p) => [p.text, p.href]);

describe('addresses in text', () => {
  it('finds web and e-mail addresses, not file names or version numbers', () => {
    expect(links('Visit www.sumago.ai or https://formb.sumago.ai/apply?x=1.')).toEqual([
      ['www.sumago.ai', 'https://www.sumago.ai'],
      ['https://formb.sumago.ai/apply?x=1', 'https://formb.sumago.ai/apply?x=1'],
    ]);
    expect(links('Write to hr@sumago.com today')).toEqual([['hr@sumago.com', 'mailto:hr@sumago.com']]);
    expect(links('see example.com/apply, and college.edu.in!')).toEqual([
      ['example.com/apply', 'https://example.com/apply'],
      ['college.edu.in', 'https://college.edu.in'],
    ]);
    expect(links('(sumago.ai)')).toEqual([['sumago.ai', 'https://sumago.ai']]);
    expect(links('report.pdf, notes.txt, version 1.2 and a.b')).toEqual([]);
  });
});

describe('showing a description', () => {
  it('keeps the formatting, removes what could run, and opens links in a new tab', () => {
    const { container } = render(
      <Description
        text={
          '<p><strong>Bold</strong> <u>under</u> <span style="font-family:Georgia, serif">serif</span> www.example.com</p>' +
          '<ul><li>One</li></ul><p><a href="https://sumago.ai">Sumago</a><img src="x" onerror="alert(1)"><script>alert(2)</script></p>'
        }
      />,
    );
    expect(container.querySelector('strong')?.textContent).toBe('Bold');
    expect(container.querySelector('u')?.textContent).toBe('under');
    expect(container.querySelector('li')?.textContent).toBe('One');
    expect((container.querySelector('span[style]') as HTMLElement).style.fontFamily).toContain('Georgia');
    expect(container.querySelector('img, script')).toBeNull();
    const typed = screen.getByRole('link', { name: 'www.example.com' });
    expect(typed).toHaveAttribute('href', 'https://www.example.com');
    expect(typed).toHaveAttribute('target', '_blank');
    expect(typed).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(screen.getByRole('link', { name: 'Sumago' })).toHaveAttribute('target', '_blank');
  });

  it('shows an older plain description with its line breaks and linked addresses', () => {
    render(<Description text={'Apply by Friday.\nDetails at example.com or mail hr@example.com'} />);
    expect(screen.getByRole('link', { name: 'example.com' })).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: 'hr@example.com' })).toHaveAttribute('href', 'mailto:hr@example.com');
    expect(screen.getByRole('link', { name: 'hr@example.com' })).not.toHaveAttribute('target');
  });

  it('links addresses in Markdown without touching links written in it', () => {
    render(<Markdown text={'See [the rules](https://example.com/rules) and www.sumago.ai'} />);
    expect(screen.getByRole('link', { name: 'the rules' })).toHaveAttribute('href', 'https://example.com/rules');
    expect(screen.getByRole('link', { name: 'www.sumago.ai' })).toHaveAttribute('href', 'https://www.sumago.ai');
  });

  it('shows nothing for an empty description and plain words where one line is needed', () => {
    const { container } = render(<Description text={null} />);
    expect(container.innerHTML).toBe('');
    expect(descriptionText('<p>For <strong>new</strong></p><ul><li>interns</li></ul>')).toBe('For new interns');
  });
});

describe('the description editor', () => {
  it('names the field and counts the characters of the text, not of the formatting', () => {
    render(<DescriptionField label="Description" max={20} value="<p><strong>Hello</strong> <u>world</u></p>" onChange={() => {}} />);
    expect(screen.getByRole('group', { name: /Description/ })).toBeInTheDocument();
    expect(screen.getByText('11 / 20')).toBeInTheDocument();
  });

  it('marks a text over the limit and shows the error', () => {
    render(<DescriptionField label="Description" max={5} value="<p>Too long</p>" error="Description must be at most 5 characters" onChange={() => {}} />);
    expect(screen.getByText('8 / 5')).toHaveClass('is-over');
    expect(screen.getByRole('alert')).toHaveTextContent('at most 5 characters');
  });
});
