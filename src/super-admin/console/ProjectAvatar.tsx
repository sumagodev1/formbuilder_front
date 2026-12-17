/* A project's initial on a soft tile; the tint is picked from its id, so a project keeps its colour everywhere. */
export function ProjectAvatar({ name, seed }: { name: string; seed: string }) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span className={`sa-pav t${h % 5}`} aria-hidden="true">
      {(name.trim().charAt(0) || '?').toUpperCase()}
    </span>
  );
}
