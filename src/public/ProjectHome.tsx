import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, assetUrl } from '../api';
import { Spinner } from '../components/ui';
import type { SiteConfig } from '../engine';
import { Site, type SiteContext } from '../website/Site';
import FormPage from './FormPage';

/*
 * /{projectSlug}: the project's public website when the project shows one (published and switched on in the
 * workspace), otherwise its default form exactly as before. The server decides; an old path redirects to the current one.
 */
type Answer = { mode: 'form'; redirectTo: string | null } | { mode: 'website'; redirectTo: string | null; site: SiteConfig; project: { name: string; slug: string; contact: SiteContext['contact'] }; defaultForm: string | null; forms: SiteContext['forms'] };

export default function ProjectHome() {
  const { projectSlug = '' } = useParams();
  const navigate = useNavigate();
  const [answer, setAnswer] = useState<Answer | null>(null);

  useEffect(() => {
    let live = true;
    setAnswer(null);
    api<Answer>(`/public/site/${encodeURIComponent(projectSlug)}`)
      .then((r) => {
        if (!live) return;
        if (r.data.redirectTo) navigate(r.data.redirectTo + window.location.hash, { replace: true });
        else setAnswer(r.data);
      })
      /* Unknown or unavailable: the form page shows the right message. */
      .catch(() => live && setAnswer({ mode: 'form', redirectTo: null }));
    return () => {
      live = false;
    };
  }, [projectSlug, navigate]);

  useEffect(() => {
    if (answer?.mode !== 'website') return;
    const s = answer.site;
    document.title = s.seo.title;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'description';
      document.head.appendChild(meta);
    }
    meta.content = s.seo.description;
    const fav = assetUrl(s.seo.favicon);
    if (fav) {
      let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = fav;
    }
    /* A link to a section (/{project}#faqs) lands on it once the page is drawn. */
    const hash = decodeURIComponent(window.location.hash.slice(1));
    if (hash) requestAnimationFrame(() => document.getElementById(hash)?.scrollIntoView());
  }, [answer]);

  if (!answer) return <Spinner />;
  if (answer.mode === 'form') return <FormPage />;
  return <Site site={answer.site} ctx={{ projectSlug: answer.project.slug, projectName: answer.project.name, defaultForm: answer.defaultForm, forms: answer.forms, contact: answer.project.contact }} />;
}
