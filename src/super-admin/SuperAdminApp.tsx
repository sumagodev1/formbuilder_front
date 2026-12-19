import { Navigate, Route, Routes } from 'react-router-dom';
import { PlatformAdmins, PlatformLogin, PlatformNewProject, PlatformProject, PlatformProjects, PlatformProvider, PlatformSecurity, PlatformSettingsPage, WithSubscriptions } from './SuperAdmin';
import { ConsoleDashboard } from './console/Dashboard';
import { ConsoleLayout } from './console/Shell';
import { PlatformActivity } from './Activity';
import { PlatformPlanEdit, PlatformPlans } from './Plans';
import { PlatformProjectAdmin, PlatformProjectAdmins } from './ProjectAdmins';
import { PlatformAccess, PlatformAdminRoles, PlatformAdminSecurity, PlatformSecurityLog, PlatformSessions } from './AdminSecurity';
import { PlatformPeople } from './People';
import { PlatformPeopleSettings } from './PeopleSettings';
import { PlatformPerson } from './PersonProfile';

/* The Platform Super Admin console (/super-admin/…), loaded only when it is opened. */
export default function SuperAdminApp() {
  return (
    <PlatformProvider>
      <Routes>
        <Route path="login" element={<PlatformLogin />} />
        <Route element={<ConsoleLayout />}>
          <Route index element={<ConsoleDashboard />} />
          <Route path="projects" element={<PlatformProjects />} />
          <Route path="projects/new" element={<PlatformNewProject />} />
          <Route path="projects/:id" element={<PlatformProject />} />
          <Route path="plans" element={<WithSubscriptions><PlatformPlans /></WithSubscriptions>} />
          <Route path="plans/:id" element={<WithSubscriptions><PlatformPlanEdit /></WithSubscriptions>} />
          <Route path="people" element={<PlatformPeople />} />
          <Route path="people/settings" element={<PlatformPeopleSettings />} />
          <Route path="people/:id" element={<PlatformPerson />} />
          <Route path="project-admins" element={<PlatformProjectAdmins />} />
          <Route path="project-admins/:id" element={<PlatformProjectAdmin />} />
          <Route path="admin-roles" element={<PlatformAdminRoles />} />
          <Route path="access" element={<PlatformAccess />} />
          <Route path="sessions" element={<PlatformSessions />} />
          <Route path="admin-security" element={<PlatformAdminSecurity />} />
          <Route path="security-log" element={<PlatformSecurityLog />} />
          <Route path="admins" element={<PlatformAdmins />} />
          <Route path="activity" element={<PlatformActivity />} />
          <Route path="security" element={<PlatformSecurity />} />
          <Route path="settings" element={<PlatformSettingsPage />} />
          <Route path="*" element={<Navigate to="/super-admin" replace />} />
        </Route>
      </Routes>
    </PlatformProvider>
  );
}
