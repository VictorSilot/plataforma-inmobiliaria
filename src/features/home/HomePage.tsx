import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { supabase } from '@/lib/supabase';
import { formatBRL, formatDate } from '@/lib/utils';
import { Alert, Card, CardBody, CardHeader, Select } from '@/components/ui';
import logoMariel from '@/assets/logo-mariel.jpg';

/** Dashboard gerencial (Evolução §5): plano do dia, alertas e indicadores
 * com dados reais das tabelas. Tabelas da migração 018 podem ainda não
 * existir no banco: erros viram zeros, nunca quebram a tela. */
type Period = 'hoje' | 'semana' | 'mes' | 'trimestre' | 'ano';
function periodStart(p: Period): Date {
  const now = new Date(); const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (p === 'semana') d.setDate(d.getDate() - 7);
  if (p === 'mes') d.setDate(1);
  if (p === 'trimestre') d.setMonth(d.getMonth() - 3);
  if (p === 'ano') { d.setMonth(0); d.setDate(1); }
  return d;
}

async function rows(table: string, companyId: string, select = '*'): Promise<Array<Record<string, unknown>>> {
  if (!supabase) return [];
  const { data, error } = await supabase.from(table).select(select).eq('company_id', companyId).limit(1000);
  return error ? [] : ((data ?? []) as unknown as Array<Record<string, unknown>>);
}
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v ?? 0)) || 0;
const sum = (list: Array<Record<string, unknown>>, key: string) => list.reduce((a, r) => a + num(r[key]), 0);

export function HomePage() {
  const { company, companyId } = useCurrentCompany();
  const { profile } = useCurrentUser();
  const [period, setPeriod] = useState<Period>('mes');
  const [brokerId, setBrokerId] = useState('');
  const [opType, setOpType] = useState('');

  const q = useQuery({
    queryKey: ['dashboard', companyId],
    enabled: Boolean(companyId),
    queryFn: async () => {
      const cid = companyId as string;
      const [properties, contacts, visits, tasks, rentals, charges, operations, brokers, settlements] =
        await Promise.all([
          rows('properties', cid, 'id,status,purpose,created_at'),
          rows('contacts', cid, 'id,status,created_at,next_activity_at,last_contact_at,responsible_broker_id'),
          rows('visits', cid, 'id,scheduled_at,status'),
          rows('contact_tasks', cid, 'id,title,due_at,status,priority'),
          rows('rental_contracts', cid, 'id,status,end_date,start_date,monthly_value,admin_commission_percent,broker_id'),
          rows('rent_charges', cid, 'id,status,due_date,total_value,base_value'),
          rows('sales_operations', cid),
          rows('brokers', cid, 'id'),
          rows('owner_settlements', cid, 'id,status,net_value'),
        ]);
      return { properties, contacts, visits, tasks, rentals, charges, operations, brokers, settlements };
    },
  });
  const d = q.data;
  const start = periodStart(period);
  const inPeriod = (v: unknown) => typeof v === 'string' && new Date(v) >= start;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const inDays = (v: unknown, days: number) => typeof v === 'string' &&
    new Date(v) >= today && new Date(v) <= new Date(today.getTime() + days * 86400000);

  const ops = (d?.operations ?? []).filter((o) =>
    (!brokerId || o.broker_id === brokerId) && (!opType || o.operation_type === opType));
  const opsPeriod = ops.filter((o) => inPeriod(o.closed_at ?? o.created_at));
  const vendas = opsPeriod.filter((o) => o.operation_type === 'venda');
  const locacoes = opsPeriod.filter((o) => o.operation_type === 'locacao');
  const regularizacoes = opsPeriod.filter((o) => o.operation_type === 'regularizacao');
  const comPotencial = sum(ops.filter((o) => o.commission_status === 'estimada'), 'commission_total');
  const comConfirmada = sum(ops.filter((o) => ['contratada', 'devengada'].includes(String(o.commission_status))), 'commission_total');
  const comRecebida = sum(ops, 'amount_received');
  const comPendente = sum(ops, 'commission_total') - comRecebida;
  const recorrente = (d?.rentals ?? []).filter((r) => r.status === 'active')
    .reduce((a, r) => a + (num(r.monthly_value) * num(r.admin_commission_percent)) / 100, 0);

  const indicadores: Array<[string, string]> = d ? [
    ['Imóveis disponíveis', String(d.properties.filter((p) => p.status === 'available').length)],
    ['Imóveis vendidos', String(d.properties.filter((p) => p.status === 'sold').length)],
    ['Imóveis alugados', String(d.properties.filter((p) => p.status === 'rented').length)],
    ['Em negociação', String(d.properties.filter((p) => p.status === 'under_negotiation').length)],
    ['Clientes ativos', String(d.contacts.filter((c) => c.status === 'active').length)],
    ['Novos contatos no período', String(d.contacts.filter((c) => inPeriod(c.created_at)).length)],
    ['Vendas fechadas no período', String(vendas.length)],
    ['Locações fechadas no período', String(locacoes.length)],
    ['Valor das vendas', formatBRL(sum(vendas, 'property_value'))],
    ['Valor das locações (mês)', formatBRL(sum(locacoes, 'monthly_rent'))],
    ['Comissões potenciais', formatBRL(comPotencial)],
    ['Comissões confirmadas', formatBRL(comConfirmada)],
    ['Comissões recebidas', formatBRL(comRecebida)],
    ['Comissões pendentes', formatBRL(Math.max(comPendente, 0))],
    ['Receita recorrente de administração/mês', formatBRL(recorrente)],
    ['Regularizações no período', formatBRL(sum(regularizacoes, 'property_value'))],
  ] : [];

  const alertas: string[] = d ? [
    ...[30, 15, 7].map((days) => {
      const n = d.rentals.filter((r) => r.status === 'active' && inDays(r.end_date, days) && !inDays(r.end_date, days === 30 ? 15 : days === 15 ? 7 : -1)).length;
      return n ? `${n} contrato(s) de locação vencem em até ${days} dias` : '';
    }),
    d.charges.filter((c) => ['overdue', 'in_collection'].includes(String(c.status))).length
      ? `${d.charges.filter((c) => ['overdue', 'in_collection'].includes(String(c.status))).length} cobrança(s) de aluguel atrasada(s)` : '',
    d.settlements.filter((s) => s.status === 'pending').length
      ? `${d.settlements.filter((s) => s.status === 'pending').length} repasse(s) a proprietário pendente(s)` : '',
    d.contacts.filter((c) => c.status === 'active' && !c.last_contact_at).length
      ? `${d.contacts.filter((c) => c.status === 'active' && !c.last_contact_at).length} cliente(s) sem contato registrado` : '',
  ].filter(Boolean) : [];

  const visitasHoje = (d?.visits ?? []).filter((v) => inDays(v.scheduled_at, 0));
  const tarefas = (d?.tasks ?? []).filter((t) => ['pending', 'in_progress', 'overdue'].includes(String(t.status)));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <img src={logoMariel} alt="Mariel López – Corretora de Imóveis" className="h-14 w-auto object-contain" />
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Olá, {profile?.full_name ?? 'bem-vindo'}</h1>
          <p className="text-slate-600">{company?.trade_name ?? company?.legal_name ?? 'Mariel López – Corretora de Imóveis'}</p>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <Select aria-label="Período" value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
            <option value="hoje">Hoje</option><option value="semana">Esta semana</option>
            <option value="mes">Este mês</option><option value="trimestre">Este trimestre</option>
            <option value="ano">Este ano</option>
          </Select>
          <Select aria-label="Tipo de operação" value={opType} onChange={(e) => setOpType(e.target.value)}>
            <option value="">Todas as operações</option><option value="venda">Venda</option>
            <option value="locacao">Locação</option><option value="regularizacao">Regularização</option>
          </Select>
          <Select aria-label="Corretor" value={brokerId} onChange={(e) => setBrokerId(e.target.value)}>
            <option value="">Todos os corretores</option>
            {(d?.brokers ?? []).map((b) => <option key={String(b.id)} value={String(b.id)}>Corretor {String(b.id).slice(0, 8)}</option>)}
          </Select>
        </div>
      </div>

      {q.isLoading && <p className="text-sm text-slate-500">Carregando indicadores…</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Plano do dia" /><CardBody className="space-y-2 text-sm">
          <p><strong>{visitasHoje.length}</strong> visita(s) hoje · <Link className="text-emerald-700 hover:underline" to="/visitas">ver visitas</Link></p>
          {tarefas.slice(0, 8).map((t) => (
            <p key={String(t.id)}>• {String(t.title)} {t.due_at ? `— ${formatDate(String(t.due_at))}` : ''} ({String(t.status)})</p>
          ))}
          {tarefas.length === 0 && <p className="text-slate-500">Sem tarefas pendentes.</p>}
        </CardBody></Card>
        <Card><CardHeader title="Alertas importantes" /><CardBody className="space-y-2 text-sm">
          {alertas.length === 0 && <p className="text-slate-500">Nenhum alerta no momento.</p>}
          {alertas.map((a) => <Alert key={a} variant="warning">{a}</Alert>)}
        </CardBody></Card>
      </div>

      <Card><CardHeader title="Indicadores comerciais e financeiros" /><CardBody>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {indicadores.map(([label, value]) => (
            <div key={label} className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-xs text-slate-500">{label}</p>
              <p className="text-lg font-bold text-slate-900">{value}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-500">Comissão potencial não é dinheiro recebido: os estados são separados em Vendas e comissões.</p>
      </CardBody></Card>
    </div>
  );
}
