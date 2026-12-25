import { Outlet } from 'react-router';
import { RequireAuth } from '../auth/RequireAuth';
import { AppNav } from './AppNav';
import { OutboxStatus } from './OutboxStatus';

/**
 * The control surface, behind sign-in, with the role-based bottom nav. Child routes render here.
 * OutboxStatus sends waiting entries from every screen and says above each screen what still waits.
 */
export function ControlRoute() {
  return (
    <RequireAuth>
      <OutboxStatus />
      <Outlet />
      <AppNav />
    </RequireAuth>
  );
}
