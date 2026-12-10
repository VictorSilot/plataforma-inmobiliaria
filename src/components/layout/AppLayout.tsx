import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { navItems } from '@/routes';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { hasAnyRole } from '@/lib/roles';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';

export function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { company } = useCurrentCompany();
  const { profile, roleNames, user } = useCurrentUser();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const visibleNavItems = navItems.filter(
    (item) => !item.roles || hasAnyRole(roleNames, item.roles),
  );

  async function handleSignOut() {
    if (supabase) await supabase.auth.signOut();
    queryClient.clear();
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Barra superior */}
      <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4">
        <button
          type="button"
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
          onClick={() => setSidebarOpen((open) => !open)}
          aria-label={sidebarOpen ? 'Cerrar menú' : 'Abrir menú'}
        >
          ☰
        </button>
        <span className="text-base font-bold text-emerald-800">Plataforma Inmobiliaria</span>
        <span className="hidden text-sm text-slate-400 md:inline">·</span>
        <span className="hidden truncate text-sm text-slate-600 md:inline">
          {company?.trade_name ?? company?.legal_name ?? 'Sin empresa'}
        </span>
        <div className="ml-auto flex items-center gap-3">
          <span className="hidden text-sm text-slate-600 sm:inline">
            {profile?.full_name ?? user?.email}
          </span>
          <Button variant="secondary" size="sm" onClick={handleSignOut}>
            Cerrar sesión
          </Button>
        </div>
      </header>

      <div className="flex">
        {/* Menú lateral */}
        <aside
          className={cn(
            'fixed inset-y-14 left-0 z-30 w-60 shrink-0 border-r border-slate-200 bg-white px-3 py-4 transition-transform lg:static lg:translate-x-0',
            sidebarOpen ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          <nav aria-label="Menú principal" className="flex flex-col gap-1">
            {visibleNavItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end ?? false}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'rounded-lg px-3 py-2 text-sm font-medium',
                    isActive
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'text-slate-700 hover:bg-slate-100',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <p className="mt-6 px-3 text-xs text-slate-400">
            Sesión: {profile?.email ?? user?.email ?? '—'}
          </p>
        </aside>

        {/* Contenido */}
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
