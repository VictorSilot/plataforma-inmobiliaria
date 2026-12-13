import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import { anonymizeContact, getContact } from '@/features/clientes/services/contacts';
import type { ContactWithRoles } from '@/features/clientes/types';

/**
 * Ferramentas LGPD (Etapa 15): exportação de dados pessoais y
 * anonimização de um contato.
 *
 * EXPORTAÇÃO: reúne TODOS os dados pessoais do contato que
 * guarda a plataforma — a ficha do contato, seus papéis,
 * documentos (apenas metadados: nome e caminho no Storage; o conteúdo
 * do arquivo vive no Storage e não é incluído no JSON), histórico
 * de interações, tarefas, visitas, contratos, aluguéis, mensagens
 * e consultas do portal — e os retorna como um único objeto JSON
 * pronto para baixar. A exportação se registra em audit_log como
 * melhor esforço (action = 'export'): em um projeto Supabase real
 * o frontend não pode escrever em audit_log (RLS, apenas service_role),
 * portanto `auditLogged` indica se ficou registrado ou não; nunca
 * bloqueia a exportação.
 *
 * ANONIMIZAÇÃO: reutiliza o serviço da Etapa 3
 * (`anonymizeContact`): mascara os dados pessoais do contato
 * e o arquiva, SEM apagar os registros vinculados (contratos,
 * visitas, aluguéis), que se mantêm para a rastreabilidade do
 * negócio. Esta função verifica depois relendo o contato que
 * os campos pessoais ficaram mascarados; se não for assim, lança
 * um erro em vez de afirmar que se anonimizou. Os arquivos já
 * enviados ao Storage NÃO se apagam aqui (limitação documentada da
 * Etapa 3): sua exclusão é tarefa do administrador em Supabase.
 */

export interface ContactDataExport {
  exportedAt: string;
  companyId: string;
  contactId: string;
  /** Aviso sobre o alcance da exportação (o quê inclui e o quê não). */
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
  'Exportação LGPD: inclui todos os dados pessoais do contato guardados no banco de dados. ' +
  'Os documentos aparecem apenas com seus metadados (nome e caminho no Storage); o conteúdo dos arquivos ' +
  'não está incluído neste JSON e deve ser baixado do Storage. Os registros vinculados (contratos, ' +
  'aluguéis, visitas) são incluídos com seus dados porque pertencem ao histórico do titular.';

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

/** Reúne todos os dados pessoais de um contato (LGPD, direito de acesso/portabilidade). */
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

  // Registro da exportação em audit_log (melhor esforço, nunca
  // bloqueia: em Supabase real a escrita é via service_role).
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
 * Anonimiza um contato (LGPD) e VERIFICA o resultado relendo o
 * contato: nome mascarado, documentos e contato apagados y
 * status 'archived'. Se a verificação falha, lança um erro.
 */
export async function anonymizeContactAndVerify(
  companyId: string,
  contactId: string,
  userId: string | null,
): Promise<ContactWithRoles> {
  await anonymizeContact(companyId, contactId, userId);
  const after = await getContact(companyId, contactId);
  if (!after)
    throw new Error('Não foi possível verificar a anonimização: o contato não foi encontrado.');
  const personalStillPresent =
    after.cpf !== null ||
    after.email !== null ||
    after.phone !== null ||
    after.whatsapp !== null ||
    after.full_name !== 'Cliente anonimizado';
  if (personalStillPresent || after.status !== 'archived') {
    throw new Error(
      'A anonimização não foi verificada: os dados pessoais continuam visíveis ou o contato não ficou arquivado. Revise o registro antes de continuar.',
    );
  }
  return after;
}

/** Baixa um objeto como arquivo JSON no navegador. */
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
