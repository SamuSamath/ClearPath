import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { Ambulance, LayoutDashboard, MessagesSquare, ShieldAlert, Smartphone } from 'lucide-react';
import { Header } from '../components/Header';
import { Footer } from '../components/Footer';
import { Notice } from '../components/Notice';
import { StreamInspector } from '../components/StreamInspector';
import { cx } from '../lib/ui';

export const ROLE_LINKS = [
  { to: '/', label: 'Control Tower', icon: LayoutDashboard },
  { to: '/ambulance', label: 'Ambulance Operator', icon: Ambulance },
  { to: '/police', label: 'Traffic Police', icon: ShieldAlert },
  { to: '/road-users', label: 'Road Users', icon: Smartphone },
  { to: '/alerts', label: 'Junction Alerts & Messages', icon: MessagesSquare },
] as const;

export function RoleNav() {
  return (
    <nav className="fixed inset-x-0 top-16 z-[990] flex h-11 items-center gap-1 overflow-x-auto border-b border-slate-800 bg-slate-950/95 px-3 backdrop-blur">
      {ROLE_LINKS.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end
          className={({ isActive }) =>
            cx(
              'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition',
              isActive ? 'bg-cyan-500/15 text-cyan-200 ring-1 ring-cyan-500/50' : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200',
            )
          }
        >
          <Icon className="h-4 w-4" />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

/** Page frame for the role views: the Control Tower header, a role nav bar, then the page. */
export function RoleShell({ children, fill }: { children: ReactNode; fill?: boolean }) {
  return (
    <div className={cx('flex min-h-screen flex-col bg-slate-950 text-slate-100', fill && 'lg:h-screen')}>
      <Header />
      <RoleNav />
      <Notice />
      <main className={cx('mt-[108px] flex-1 p-3', fill && 'lg:min-h-0')}>{children}</main>
      <Footer />
      <StreamInspector />
    </div>
  );
}

export function Panel({ title, icon, right, children, className }: { title: string; icon?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-xl border border-slate-800 bg-slate-900/90 p-3', className)}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          {icon}
          {title}
        </h2>
        {right}
      </div>
      {children}
    </section>
  );
}
