import { Link } from 'react-router-dom';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Alert, Card, CardBody, CardHeader } from '@/components/ui';
import { hasRole } from '@/lib/roles';

/**
 * Inicio: resumen de la empresa y accesos a lo que ya existe en la
 * Etapa 2. Sin datos inventados: solo muestra la empresa, el usuario y
 * sus roles reales. Los módulos de negocio (CRM, inmuebles, etc.) se
 * añadirán en las etapas 3–15.
 */
export function HomePage() {
  const { company, isLoading: companyLoading } = useCurrentCompany();
  const { profile, roleNames, isLoading: userLoading } = useCurrentUser();

  if (companyLoading || userLoading) {
    return <p className="text-sm text-slate-500">Cargando…</p>;
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Hola, {profile?.full_name ?? 'bienvenido'}
        </h1>
        <p className="text-slate-600">
          {company?.trade_name ?? company?.legal_name ?? 'Sin empresa'}
        </p>
      </div>

      <Card>
        <CardHeader title="Tu empresa" />
        <CardBody className="space-y-2 text-sm">
          <p>
            <span className="font-medium text-slate-700">Razón social: </span>
            {company?.legal_name ?? '—'}
          </p>
          <p>
            <span className="font-medium text-slate-700">Correo: </span>
            {company?.email ?? '—'}
          </p>
          <p>
            <span className="font-medium text-slate-700">Tus roles: </span>
            {roleNames.length > 0 ? roleNames.join(', ') : 'Sin roles asignados todavía.'}
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            <Link to="/perfil" className="text-emerald-700 hover:underline">
              Ver mi perfil →
            </Link>
            {hasRole(roleNames, 'admin') && (
              <>
                <Link to="/empresas" className="text-emerald-700 hover:underline">
                  Mi empresa →
                </Link>
                <Link to="/empresas/usuarios" className="text-emerald-700 hover:underline">
                  Usuarios y roles →
                </Link>
              </>
            )}
          </div>
        </CardBody>
      </Card>

      <Alert variant="info" title="Etapa 2: acceso y seguridad">
        La plataforma ya tiene inicio de sesión, empresas, usuarios y roles con aislamiento entre
        empresas. Los módulos de negocio (clientes, inmuebles, visitas, contratos…) llegan en las
        etapas siguientes.
      </Alert>
    </div>
  );
}
