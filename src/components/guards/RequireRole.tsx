import type { ReactNode } from 'react';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { hasAnyRole, type RoleKey } from '@/lib/roles';
import { Alert, Card, CardBody } from '@/components/ui';

/**
 * Exige uno de los roles indicados (claves de programa, ver src/lib/roles.ts).
 * La interfaz oculta las opciones, pero la barrera real es RLS en la base
 * de datos: un usuario sin rol tampoco puede leer ni escribir esos datos
 * aunque llame directamente a la API.
 */
export function RequireRole({ roles, children }: { roles: RoleKey[]; children: ReactNode }) {
  const { roleNames, isLoading } = useCurrentUser();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <p className="text-sm text-slate-500">Cargando…</p>
      </div>
    );
  }

  if (!hasAnyRole(roleNames, roles)) {
    return (
      <Card>
        <CardBody>
          <Alert variant="warning" title="Acceso denegado">
            No tienes permiso para ver esta sección. Si crees que deberías tener acceso, pídele a un
            administrador de tu empresa que revise tus roles.
          </Alert>
        </CardBody>
      </Card>
    );
  }

  return <>{children}</>;
}
