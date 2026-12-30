import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useBackTarget, useConfirmLeave } from './BackContext';
import { useDialog } from '../components/Dialog';
import { heldSaleSummary, useHeldSale } from '../lib/heldSale';
import { customerName } from '../types/domain';
import { forgetUnanswered } from '../lib/sendOnce';
import { usesTemporaryPassword } from '../lib/passwordRules';
import { StoreSwitcher } from './StoreSwitcher';

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `px-3 py-2 rounded-lg text-sm font-medium ${
    isActive ? 'bg-blue-100 text-blue-800' : 'text-slate-600 hover:bg-slate-100'
  }`;

// Show a striped bar only on the test build (set VITE_APP_ENV=test in that
// environment's .env). Production leaves the var unset → plain white navbar.
const isTestEnv = import.meta.env.VITE_APP_ENV === 'test';
const testStripe = {
  backgroundImage:
    'repeating-linear-gradient(45deg, #fef3c7, #fef3c7 12px, #fde68a 12px, #fde68a 24px)',
};

export function AppShell() {
  const { signOut, isAdmin, user } = useAuth();
  const { confirm } = useDialog();
  const heldSale = useHeldSale(user?.id);
  const navigate = useNavigate();
  const location = useLocation();
  const backTarget = useBackTarget();
  const confirmLeave = useConfirmLeave();
  const showBack = location.pathname !== '/';

  // Trying again repeats a request only on the page it was made on, for the same person.
  useEffect(() => forgetUnanswered, [location.pathname, user?.id]);

  // Signing out discards a ticket in progress, so say so first.
  async function confirmSignOut() {
    if (heldSale) {
      const ok = await confirm({
        title: 'Discard the ticket in progress?',
        message:
          `You have a ticket in progress (${heldSaleSummary(heldSale, heldSale.customer ? customerName(heldSale.customer) : null)}). Signing out discards it.` +
          (heldSale.attempt ? " It isn't known yet whether its sale was saved: check Sales before ringing it again." : ''),
        confirmLabel: 'Discard and sign out',
        cancelLabel: 'Keep ticket',
        tone: 'danger',
      });
      if (!ok) return;
    }
    await signOut();
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header
        className={`border-b ${isTestEnv ? 'border-amber-300' : 'bg-white border-slate-200'}`}
        style={isTestEnv ? testStripe : undefined}
      >
        <div className="mx-auto max-w-5xl px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <NavLink to="/" className="font-bold text-slate-900 hover:text-blue-700">
              AceStock
            </NavLink>
            {isTestEnv && (
              <span className="rounded-full bg-amber-800 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-amber-50">
                Test
              </span>
            )}
            <nav className="flex gap-1">
              <NavLink to="/sales/new" className={navLinkClass}>
                New Sale
              </NavLink>
              <NavLink to="/sales" end className={navLinkClass}>
                Sales
              </NavLink>
              <NavLink to="/products" className={navLinkClass}>
                Products
              </NavLink>
              <NavLink to="/string-jobs/open" className={navLinkClass}>
                Open Re-Strings
              </NavLink>
              <NavLink to="/string-jobs/completed" className={navLinkClass}>
                Completed Re-Strings
              </NavLink>
              <NavLink to="/demos" className={navLinkClass}>
                Demos
              </NavLink>
              {isAdmin && (
                <NavLink to="/reports" className={navLinkClass}>
                  Reports
                </NavLink>
              )}
              {isAdmin && (
                <NavLink to="/settings" className={navLinkClass}>
                  Settings
                </NavLink>
              )}
            </nav>
          </div>
          <div className="flex items-center gap-4">
            <NavLink to="/account" className={navLinkClass}>
              My account
            </NavLink>
            <button
              onClick={() => void confirmSignOut()}
              className="text-sm text-slate-600 hover:text-red-600"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>
      <StoreSwitcher hasTicket={Boolean(heldSale)} />
      {/* A reminder, not a block: new accounts start on an admin-given password. */}
      {usesTemporaryPassword(user?.user_metadata) && location.pathname !== '/account' && (
        <div className="border-b border-amber-300 bg-amber-50">
          <p className="mx-auto max-w-5xl px-4 py-2 text-sm text-amber-900">
            You're using a temporary password.{' '}
            <Link to="/account" className="font-semibold underline">
              Change it
            </Link>
          </p>
        </div>
      )}
      <main className="mx-auto max-w-5xl px-4 py-6">
        {showBack && (
          <button
            onClick={async () => {
              if (!(await confirmLeave())) return;
              if (backTarget) navigate(backTarget);
              else navigate(-1);
            }}
            className="mb-4 flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-blue-700"
          >
            <span aria-hidden>‹</span> Back
          </button>
        )}
        <Outlet />
      </main>
    </div>
  );
}
