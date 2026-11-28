import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useLocation } from 'react-router-dom';
import { Ambulance, LayoutDashboard, Menu, MessagesSquare, ShieldAlert, Smartphone, X } from 'lucide-react';
import { cx } from '../lib/ui';

export const ROLE_LINKS = [
  { to: '/', label: 'Control Tower', icon: LayoutDashboard },
  { to: '/ambulance', label: 'Ambulance Operator', icon: Ambulance },
  { to: '/police', label: 'Traffic Police', icon: ShieldAlert },
  { to: '/road-users', label: 'Road Users', icon: Smartphone },
  { to: '/alerts', label: 'Junction Alerts & Messages', icon: MessagesSquare },
] as const;

/** Hamburger button + drop-down page menu for phones and small tablets (hidden from md up unless `always`). */
export function NavMenu({ always }: { always?: boolean }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className={cx('shrink-0', !always && 'md:hidden')}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? 'Close menu' : 'Open menu'}
        aria-expanded={open}
        className="grid h-9 w-9 place-items-center rounded-lg bg-slate-900 text-slate-200 ring-1 ring-slate-700 hover:bg-slate-800"
      >
        {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>
      {open &&
        // Portal to <body>: the fixed header is its own stacking context, so a menu inside it
        // would sit under the map's zoom controls.
        createPortal(
        <>
          <div className="fixed inset-x-0 bottom-0 top-16 z-[1100] bg-slate-950/70" onClick={() => setOpen(false)} />
          <nav className="fixed inset-x-3 top-[68px] z-[1101] rounded-xl border border-slate-700 bg-slate-900 p-2 shadow-2xl">
            <div className="px-2 pb-1.5 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Pages</div>
            {ROLE_LINKS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end
                className={({ isActive }) =>
                  cx(
                    'flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-semibold',
                    isActive ? 'bg-cyan-500/15 text-cyan-200' : 'text-slate-200 hover:bg-slate-800',
                  )
                }
              >
                <Icon className="h-5 w-5" />
                {label}
              </NavLink>
            ))}
          </nav>
        </>,
        document.body,
      )}
    </div>
  );
}
