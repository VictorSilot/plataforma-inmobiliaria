import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import type { AuditFilters } from './types';
import { listAuditActors, listAuditEntries } from './services/audit';
import { listBackups, verifyBackup } from './services/backups';
import type { Backup } from './types';
import { anonymizeContactAndVerify, downloadJson, exportContactData } from './services/lgpd';

/**
 * Hooks de datos del módulo de auditoría (Etapa 15).
 *
 * El visor de auditoría y el panel de respaldos son solo para
 * administrador y financiero (las páginas usan RequireRole); la
 * barrera real es RLS en la base de datos.
 */

export function useCurrentUserId(): string | null {
  const { user } = useCurrentUser();
  return user?.id ?? null;
}

export function useAuditEntries(companyId: string | null, filters: AuditFilters) {
  return useQuery({
    queryKey: ['auditoria', companyId, filters],
    queryFn: () => listAuditEntries(companyId as string, filters),
    enabled: Boolean(companyId),
  });
}

export function useAuditActors(companyId: string | null) {
  return useQuery({
    queryKey: ['auditoria-actores', companyId],
    queryFn: () => listAuditActors(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function useBackups(companyId: string | null) {
  return useQuery({
    queryKey: ['respaldos', companyId],
    queryFn: () => listBackups(companyId as string),
    enabled: Boolean(companyId),
  });
}

/** "Verificar respaldo" es una revisión de metadatos (ver services/backups.ts): no toca la red. */
export function useVerifyBackup() {
  return useMutation({
    mutationFn: async (backup: Backup) => verifyBackup(backup),
  });
}

export function useExportContactData(companyId: string | null) {
  const userId = useCurrentUserId();
  return useMutation({
    mutationFn: async (contactId: string) => {
      const { exportData, auditLogged } = await exportContactData(
        companyId as string,
        contactId,
        userId,
      );
      downloadJson(exportData, `datos-personales-${contactId}.json`);
      return { contactId, auditLogged };
    },
  });
}

export function useAnonymizeContact(companyId: string | null) {
  const queryClient = useQueryClient();
  const userId = useCurrentUserId();
  return useMutation({
    mutationFn: (contactId: string) =>
      anonymizeContactAndVerify(companyId as string, contactId, userId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['clientes'] });
      void queryClient.invalidateQueries({ queryKey: ['cliente'] });
    },
  });
}
