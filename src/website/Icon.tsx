import { ICON_PATHS } from './icon-paths';

/* A stroke icon of the platform's set, chosen by name (unknown names show a check mark). Static markup only. */
export function Icon({ name, className }: { name: string | null | undefined; className?: string }) {
  const markup = ICON_PATHS[name ?? ''] ?? ICON_PATHS.check;
  return <svg className={`ws-icon ${className ?? ''}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: markup! }} />;
}
