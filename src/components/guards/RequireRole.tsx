import type { ReactNode } from 'react';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { hasAnyRole, type RoleKey } from '@/lib/roles';
import { Alert, Card, CardBody } from '@/components/ui';

/**
 * Exige um dos perfis indicados (chaves de programa, ver src/lib/roles.ts).
 * A interface oculta as opções, mas a barreira real é o RLS no banco
 * de dados: um usuário sem o perfil também não consegue ler nem escrever
 * esses dados mesmo chamando a API diretamente.
 */
export function RequireRole({ roles, children }: { roles: RoleKey[]; children: ReactNode }) {
  const { roleNames, isLoading } = useCurrentUser();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <p className="text-sm text-slate-500">Carregando…</p>
      </div>
    );
  }

  if (!hasAnyRole(roleNames, roles)) {
    return (
      <Card>
        <CardBody>
          <Alert variant="warning" title="Acesso negado">
            Você não tem permissão para ver esta seção. Se você acredita que deveria ter acesso, peça a um
            administrador da sua empresa para revisar seus perfis.
          </Alert>
        </CardBody>
      </Card>
    );
  }

  return <>{children}</>;
}
