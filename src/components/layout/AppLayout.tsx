import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { navItems } from '@/routes';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { hasAnyRole } from '@/lib/roles';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import logoMariel from '@/assets/logo-mariel.jpg';
import type { NavItem } from '@/types';

/** Menu lateral hierárquico (Evolução §23): categorias colapsáveis com
 * ícones, hambúrguer, desktop expandido/recolhido, móvel overlay.
 * Rotas existentes intactas: itens vêm de navItems, agrupados por prefixo. */
const CATEGORIES: Array<{ id: string; label: string; icon: string; prefixes: string[] }> = [
  { id: 'painel', label: 'Painel principal', icon: '⌂', prefixes: ['/panel', '/notificacoes'] },
  { id: 'imoveis', label: 'Imóveis', icon: '▦', prefixes: ['/inmuebles', '/captaciones', '/portal-admin', '/associadas'] },
  { id: 'crm', label: 'Clientes e CRM', icon: '◉', prefixes: ['/clientes', '/funil', '/corredores', '/visitas'] },
  { id: 'formularios', label: 'Formulários', icon: '▤', prefixes: ['/formularios'] },
  { id: 'vendas', label: 'Vendas e comissões', icon: '⬢', prefixes: ['/operacoes'] },
  { id: 'locacao', label: 'Locação', icon: '⚿', prefixes: ['/alquileres', '/vistorias', '/reparaciones'] },
  { id: 'regularizacao', label: 'Regularização', icon: '§', prefixes: ['/regularizacao'] },
  { id: 'pericia', label: 'Perícia e avaliação', icon: '◎', prefixes: ['/evaluaciones', '/pericias'] },
  { id: 'financas', label: 'Finanças', icon: 'R$', prefixes: ['/finanzas', '/dimob'] },
  { id: 'legislacao', label: 'Legislação', icon: '⚖', prefixes: ['/legislacao'] },
  { id: 'contratos', label: 'Contratos e documentos', icon: '✎', prefixes: ['/contratos', '/plantillas'] },
  { id: 'comunicacao', label: 'Comunicação e IA', icon: '✉', prefixes: ['/whatsapp', '/ia'] },
  { id: 'config', label: 'Configuração', icon: '⚙', prefixes: ['/empresas', '/perfil', '/auditoria'] },
];

function categoryOf(item: NavItem): string {
  const path = item.to.split('?')[0];
  return CATEGORIES.find((c) => c.prefixes.some((p) => path === p || path.startsWith(`${p}/`)))?.id ?? 'config';
}

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar-collapsed') === '1');
  const [openCats, setOpenCats] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem('sidebar-cats') ?? '{}') as Record<string, boolean>; }
    catch { return {}; }
  });
  const { company } = useCurrentCompany();
  const { profile, roleNames, user } = useCurrentUser();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => { localStorage.setItem('sidebar-collapsed', collapsed ? '1' : '0'); }, [collapsed]);
  useEffect(() => { localStorage.setItem('sidebar-cats', JSON.stringify(openCats)); }, [openCats]);

  const visible = navItems.filter((i) => !i.roles || hasAnyRole(roleNames, i.roles));
  const grouped = useMemo(() => CATEGORIES.map((c) => ({
    ...c, items: visible.filter((i) => categoryOf(i) === c.id),
  })).filter((c) => c.items.length > 0), [visible]);

  async function handleSignOut() {
    if (supabase) await supabase.auth.signOut();
    queryClient.clear();
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-slate-200 bg-white px-3 sm:gap-3 sm:px-4">
        <button type="button" aria-label={mobileOpen ? 'Fechar menu' : 'Abrir menu'}
          className="shrink-0 rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
          onClick={() => setMobileOpen((o) => !o)}>☰</button>
        <button type="button" aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
          className="hidden shrink-0 rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:block"
          onClick={() => setCollapsed((c) => !c)}>☰</button>
        <img src={logoMariel} alt="Mariel López – Corretora de Imóveis" className="h-10 w-auto shrink-0 object-contain" />
        <span className="hidden truncate text-sm text-slate-600 md:inline">
          {company?.trade_name ?? company?.legal_name ?? 'Mariel López – Corretora de Imóveis'}
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
          <span className="hidden text-sm text-slate-600 lg:inline">{profile?.full_name ?? user?.email}</span>
          <Link to="/" className="rounded-lg border border-emerald-700 px-2.5 py-1.5 text-sm font-medium whitespace-nowrap text-emerald-800 hover:bg-emerald-50 sm:px-3">Ver site público</Link>
          <Button variant="secondary" size="sm" onClick={handleSignOut}>Sair</Button>
        </div>
      </header>
      <div className="flex">
        {mobileOpen && <button aria-label="Fechar menu" className="fixed inset-0 top-14 z-20 bg-black/30 lg:hidden" onClick={() => setMobileOpen(false)} />}
        <aside className={cn('fixed inset-y-14 left-0 z-30 shrink-0 overflow-y-auto border-r border-slate-200 bg-white px-3 py-4 transition-all lg:static lg:translate-x-0',
          collapsed ? 'w-16' : 'w-64', mobileOpen ? 'translate-x-0' : '-translate-x-full')}>
          <nav aria-label="Menu principal" className="flex flex-col gap-1">
            {grouped.map((cat) => {
              const active = cat.items.some((i) => location.pathname === i.to || location.pathname.startsWith(`${i.to}/`));
              const open = openCats[cat.id] ?? active;
              return (
                <div key={cat.id}>
                  <button type="button" aria-expanded={open}
                    onClick={() => setOpenCats((s) => ({ ...s, [cat.id]: !open }))}
                    className={cn('flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold',
                      active ? 'text-emerald-800' : 'text-slate-600 hover:bg-slate-100')}>
                    <span aria-hidden className="w-5 text-center">{cat.icon}</span>
                    {!collapsed && <span className="flex-1">{cat.label}</span>}
                    {!collapsed && <span aria-hidden>{open ? '▾' : '▸'}</span>}
                  </button>
                  {open && cat.items.map((item) => (
                    <NavLink key={item.to} to={item.to} end={item.end ?? false}
                      onClick={() => setMobileOpen(false)} title={item.label}
                      className={({ isActive }) => cn('block rounded-lg py-1.5 pr-3 text-sm font-medium',
                        collapsed ? 'px-3 text-center' : 'pl-10',
                        isActive ? 'bg-emerald-50 text-emerald-800' : 'text-slate-700 hover:bg-slate-100')}>
                      {collapsed ? item.label.slice(0, 1) : item.label}
                    </NavLink>
                  ))}
                </div>
              );
            })}
            <Link to="/" onClick={() => setMobileOpen(false)}
              className="mt-2 rounded-lg border border-emerald-700 px-3 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-50">
              {collapsed ? '↗' : 'Ver site público'}
            </Link>
          </nav>
          {!collapsed && <p className="mt-6 px-3 text-xs break-all text-slate-400">Sessão: {profile?.email ?? user?.email ?? '—'}</p>}
        </aside>
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8"><Outlet /></main>
      </div>
    </div>
  );
}
