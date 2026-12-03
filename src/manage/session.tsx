import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api, ApiError, keys, onUnauthorized, saved } from '../api';
import { Spinner } from '../components/ui';

/*
 * The staff session of /manage: one identity, the projects it may work in, and the active project's context (roles and
 * permissions, loaded from the server — the sidebar, buttons and routes follow them; the server enforces them anyway).
 * Switching projects asks the server for a new token bound to that project and drops everything cached for the old one.
 */
export interface ProjectRef {
  id: string;
  name: string;
  code: string;
  slug: string;
  roles: string[];
}
export interface StaffUser {
  id: string;
  name: string;
  email: string;
  mustChangePassword: boolean;
}
export interface ProjectContext {
  user: StaffUser;
  project: { id: string; code: string; name: string; slug: string; description: string | null; timezone: string; settings: Record<string, unknown>; default_form_id: string | null };
  membershipId: string;
  roles: { id: string; name: string; systemKey: string | null }[];
  permissions: string[];
  isProjectAdmin: boolean;
  assignedOnly: boolean;
}

interface StaffState {
  loading: boolean;
  user: StaffUser | null;
  projects: ProjectRef[];
  context: ProjectContext | null;
  /* Increases on every project switch: pages keyed by it start again with nothing cached. */
  generation: number;
  login: (email: string, password: string) => Promise<{ projects: ProjectRef[]; activeProjectId: string | null; mustChangePassword: boolean }>;
  selectProject: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  can: (permission: string) => boolean;
}

const Ctx = createContext<StaffState | null>(null);

export function StaffProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<StaffUser | null>(null);
  const [projects, setProjects] = useState<ProjectRef[]>([]);
  const [context, setContext] = useState<ProjectContext | null>(null);
  const [generation, setGeneration] = useState(0);

  const loadContext = useCallback(async () => {
    try {
      const c = await api<ProjectContext>('/manage/context', { auth: keys.staff });
      setContext(c.data);
    } catch (e) {
      setContext(null);
      if (!(e instanceof ApiError) || e.code !== 'PROJECT_REQUIRED') throw e;
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!saved.get(keys.staff)) {
      setUser(null);
      setContext(null);
      setLoading(false);
      return;
    }
    try {
      const me = await api<{ user: StaffUser; projects: ProjectRef[]; activeProjectId: string | null }>('/manage/auth/me', { auth: keys.staff });
      setUser(me.data.user);
      setProjects(me.data.projects);
      if (me.data.activeProjectId) await loadContext().catch(() => setContext(null));
      else setContext(null);
    } catch {
      setUser(null);
      setContext(null);
    } finally {
      setLoading(false);
    }
  }, [loadContext]);

  useEffect(() => {
    onUnauthorized(keys.staff, () => {
      setUser(null);
      setContext(null);
    });
    void refresh();
    return () => onUnauthorized(keys.staff, null);
  }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    const r = await api<{ token: string; user: StaffUser; projects: ProjectRef[]; activeProjectId: string | null }>('/manage/auth/login', { method: 'POST', body: { email, password } });
    saved.set(keys.staff, r.data.token);
    setUser(r.data.user);
    setProjects(r.data.projects);
    setGeneration((g) => g + 1);
    if (r.data.activeProjectId && !r.data.user.mustChangePassword) await loadContext();
    else setContext(null);
    return { projects: r.data.projects, activeProjectId: r.data.activeProjectId, mustChangePassword: r.data.user.mustChangePassword };
  }, [loadContext]);

  const selectProject = useCallback(async (id: string) => {
    const r = await api<{ token: string }>('/manage/auth/select-project', { method: 'POST', auth: keys.staff, body: { projectId: id } });
    saved.set(keys.staff, r.data.token);
    setContext(null);
    setGeneration((g) => g + 1);
    await loadContext();
  }, [loadContext]);

  const logout = useCallback(async () => {
    await api('/manage/auth/logout', { method: 'POST', auth: keys.staff }).catch(() => undefined);
    saved.clear(keys.staff);
    setUser(null);
    setContext(null);
    setGeneration((g) => g + 1);
  }, []);

  const value = useMemo<StaffState>(
    () => ({ loading, user, projects, context, generation, login, selectProject, refresh, logout, can: (p) => !!context?.permissions.includes(p) }),
    [loading, user, projects, context, generation, login, selectProject, refresh, logout],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useStaff = () => useContext(Ctx)!;

/* A page of the workspace: signed in, password not temporary, a project chosen; optionally a permission. */
export function RequireStaff({ children, permission }: { children: ReactNode; permission?: string | string[] }) {
  const s = useStaff();
  const location = useLocation();
  if (s.loading) return <Spinner />;
  if (!s.user) return <Navigate to="/manage/login" replace state={{ from: location.pathname + location.search }} />;
  if (s.user.mustChangePassword) return <Navigate to="/manage/change-password" replace />;
  if (!s.context) return <Navigate to="/manage/select-project" replace />;
  const needed = permission === undefined ? [] : Array.isArray(permission) ? permission : [permission];
  if (needed.length && !needed.some((p) => s.can(p)))
    return (
      <div className="card">
        <h2>No access</h2>
        <p className="muted mt">Your role in this project does not include this page. Ask a project administrator if you need it.</p>
      </div>
    );
  return <>{children}</>;
}
