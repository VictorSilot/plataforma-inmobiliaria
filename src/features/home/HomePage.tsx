import { Link } from 'react-router-dom';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Alert, Card, CardBody, CardHeader } from '@/components/ui';
import { hasRole } from '@/lib/roles';

/**
 * Início: resumo da empresa e acessos ao que já existe na
 * Etapa 2. Sem dados inventados: mostra apenas a empresa, o usuário e
 * seus papéis reais. Os módulos de negócio (CRM, imóveis etc.) serão
 * adicionados nas etapas 3–15.
 */
export function HomePage() {
  const { company, isLoading: companyLoading } = useCurrentCompany();
  const { profile, roleNames, isLoading: userLoading } = useCurrentUser();

  if (companyLoading || userLoading) {
    return <p className="text-sm text-slate-500">Carregando…</p>;
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Olá, {profile?.full_name ?? 'bem-vindo'}
        </h1>
        <p className="text-slate-600">
          {company?.trade_name ?? company?.legal_name ?? 'Sem empresa'}
        </p>
      </div>

      <Card>
        <CardHeader title="Sua empresa" />
        <CardBody className="space-y-2 text-sm">
          <p>
            <span className="font-medium text-slate-700">Razão social: </span>
            {company?.legal_name ?? '—'}
          </p>
          <p>
            <span className="font-medium text-slate-700">E-mail: </span>
            {company?.email ?? '—'}
          </p>
          <p>
            <span className="font-medium text-slate-700">Seus papéis: </span>
            {roleNames.length > 0 ? roleNames.join(', ') : 'Nenhum papel atribuído ainda.'}
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            <Link to="/perfil" className="text-emerald-700 hover:underline">
              Ver meu perfil →
            </Link>
            {hasRole(roleNames, 'admin') && (
              <>
                <Link to="/empresas" className="text-emerald-700 hover:underline">
                  Minha empresa →
                </Link>
                <Link to="/empresas/usuarios" className="text-emerald-700 hover:underline">
                  Usuários e papéis →
                </Link>
              </>
            )}
          </div>
        </CardBody>
      </Card>

      <Alert variant="info" title="Etapa 2: acesso e segurança">
        A plataforma já tem login, empresas, usuários e papéis com isolamento entre
        empresas. Os módulos de negócio (clientes, imóveis, visitas, contratos…) chegam nas
        próximas etapas.
      </Alert>
    </div>
  );
}
