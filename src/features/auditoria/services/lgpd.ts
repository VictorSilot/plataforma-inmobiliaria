import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import { anonymizeContact, getContact } from '@/features/clientes/services/contacts';
import type { ContactWithRoles } from '@/features/clientes/types';

/**
 * Herramientas LGPD (Etapa 15): exportación de datos personales y
 * anonimización de un contacto.
 *
 * EXPORTACIÓN: reúne TODOS los datos personales del contacto que
 * guarda la plataforma — la ficha del contacto, sus papeles,
 * documentos (solo metadatos: nombre y ruta en Storage; el contenido
 * del archivo vive en Storage y no se incluye en el JSON), historial
 * de interacciones, tareas, visitas, contratos, alquileres, mensajes
 * y consultas del portal — y los devuelve como un único objeto JSON
 * listo para descargar. La exportación se registra en audit_log como
 * mejor esfuerzo (action = 'export'): en un proyecto Supabase real
 * el frontend no puede escribir en audit_log (RLS, solo service_role),
 * así que `auditLogged` indica si quedó registrado o no; nunca
 * bloquea la exportación.
 *
 * ANONIMIZACIÓN: reutiliza el servicio de la Etapa 3
 * (`anonymizeContact`): enmascara los datos personales del contacto
 * y lo archiva, SIN borrar los registros vinculados (contratos,
 * visitas, alquileres), que se conservan para la trazabilidad del
 * negocio. Esta función verifica después releyendo el contacto que
 * los campos personales quedaron enmascarados; si no es así, lanza
 * un error en lugar de afirmar que se anonimizó. Los archivos ya
 * subidos a Storage NO se borran aquí (limitación documentada de la
 * Etapa 3): su eliminación es tarea del administrador en Supabase.
 */

export interface ContactDataExport {
  exportedAt: string;
  companyId: string;
  contactId: string;
  /** Aviso sobre el alcance de la exportación (qué incluye y qué no). */
  scopeNote: string;
  contact: Record<string, unknown> | null;
  profiles: Record<string, unknown>[];
  documents: Record<string, unknown>[];
  interactions: Record<string, unknown>[];
  tasks: Record<string, unknown>[];
  visits: Record<string, unknown>[];
  contracts: Record<string, unknown>[];
  rentalContracts: Record<string, unknown>[];
  messages: Record<string, unknown>[];
  listingInquiries: Record<string, unknown>[];
}

export const EXPORT_SCOPE_NOTE =
  'Exportación LGPD: incluye todos los datos personales del contacto guardados en la base de datos. ' +
  'Los documentos aparecen solo con sus metadatos (nombre y ruta en Storage); el contenido de los archivos ' +
  'no se incluye en este JSON y debe descargarse desde Storage. Los registros vinculados (contratos, ' +
  'alquileres, visitas) se incluyen con sus datos porque pertenecen al historial del titular.';

async function listRows(
  table: string,
  column: string,
  value: string,
  companyId: string,
): Promise<Record<string, unknown>[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from(table)
    .select('*')
    .eq('company_id', companyId)
    .eq(column, value)
    .order('created_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as Record<string, unknown>[];
}

/** Reúne todos los datos personales de un contacto (LGPD, derecho de acceso/portabilidad). */
export async function exportContactData(
  companyId: string,
  contactId: string,
  actorId: string | null,
): Promise<{ exportData: ContactDataExport; auditLogged: boolean }> {
  const supabase = requireSupabase();
  const contact = await getContact(companyId, contactId);

  const [profiles, documents, interactions, tasks, visits, messages, inquiries] = await Promise.all(
    [
      listRows('contact_profiles', 'contact_id', contactId, companyId),
      listRows('contact_documents', 'contact_id', contactId, companyId),
      listRows('contact_interactions', 'contact_id', contactId, companyId),
      listRows('contact_tasks', 'contact_id', contactId, companyId),
      listRows('visits', 'client_id', contactId, companyId),
      listRows('messages', 'contact_id', contactId, companyId),
      listRows('listing_inquiries', 'contact_id', contactId, companyId),
    ],
  );
  const [contractsAsOwner, contractsAsClient, rentalsAsOwner, rentalsAsTenant] = await Promise.all([
    listRows('contracts', 'owner_id', contactId, companyId),
    listRows('contracts', 'client_id', contactId, companyId),
    listRows('rental_contracts', 'owner_id', contactId, companyId),
    listRows('rental_contracts', 'tenant_id', contactId, companyId),
  ]);

  const exportData: ContactDataExport = {
    exportedAt: new Date().toISOString(),
    companyId,
    contactId,
    scopeNote: EXPORT_SCOPE_NOTE,
    contact: contact ? (contact as unknown as Record<string, unknown>) : null,
    profiles,
    documents,
    interactions,
    tasks,
    visits,
    contracts: [...contractsAsOwner, ...contractsAsClient],
    rentalContracts: [...rentalsAsOwner, ...rentalsAsTenant],
    messages,
    listingInquiries: inquiries,
  };

  // Registro de la exportación en audit_log (mejor esfuerzo, nunca
  // bloquea: en Supabase real la escritura es vía service_role).
  let auditLogged: boolean;
  try {
    const { error } = await supabase.from('audit_log').insert({
      company_id: companyId,
      actor_id: actorId,
      action: 'export',
      table_name: 'contacts',
      record_id: contactId,
      old_data: null,
      new_data: { exported_at: exportData.exportedAt },
    });
    auditLogged = !error;
  } catch {
    auditLogged = false;
  }

  return { exportData, auditLogged };
}

/**
 * Anonimiza un contacto (LGPD) y VERIFICA el resultado releyendo el
 * contacto: nombre enmascarado, documentos y contacto borrados y
 * estado 'archived'. Si la verificación falla, lanza un error.
 */
export async function anonymizeContactAndVerify(
  companyId: string,
  contactId: string,
  userId: string | null,
): Promise<ContactWithRoles> {
  await anonymizeContact(companyId, contactId, userId);
  const after = await getContact(companyId, contactId);
  if (!after)
    throw new Error('No se pudo verificar la anonimización: el contacto ya no se encuentra.');
  const personalStillPresent =
    after.cpf !== null ||
    after.email !== null ||
    after.phone !== null ||
    after.whatsapp !== null ||
    after.full_name !== 'Cliente anonimizado';
  if (personalStillPresent || after.status !== 'archived') {
    throw new Error(
      'La anonimización no se verificó: los datos personales siguen visibles o el contacto no quedó archivado. Revisa el registro antes de continuar.',
    );
  }
  return after;
}

/** Descarga un objeto como archivo JSON en el navegador. */
export function downloadJson(data: unknown, fileName: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
