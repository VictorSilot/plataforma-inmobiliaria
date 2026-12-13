import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { PublicForm } from '../types';
import {
  buildPayloadSchema,
  coercePayloadValues,
  requiredFileFieldsMissing,
} from './schemas';

/**
 * Serviço público de formulários (Etapa 16).
 *
 * É consumido por um visitante SEM sessão, com a chave anônima (papel `anon`).
 * A segurança pública tem duas camadas (ver db/migrations/016_formularios_publicos.sql):
 *
 *   1. LINHAS (RLS na migração): `anon` só lê formulários
 *      ativos/abertos/não expirados, e só INSERE envios (com
 *      status = 'received') e documentos sobre esses formulários.
 *   2. COLUNAS (aqui): este serviço seleciona SOMENTE as colunas da
 *      lista branca PUBLIC_FORM_COLUMNS. NUNCA é feito `select('*')`
 *      a partir da página pública. A lista branca exclui sempre:
 *      contact_id (destinatário interno), created_by e qualquer dado
 *      de outros envios.
 *
 * `anon` NÃO pode ler envios nem documentos: este serviço nunca faz
 * SELECT sobre form_submissions nem form_documents, e o id do envio
 * é gerado no cliente (mesmo padrão do lead do portal na
 * Etapa 13: um `.select('id')` após o insert exigiria SELECT, que
 * `anon` não tem).
 */

// ---------------------------------------------------------------------------
// Lista branca de colunas públicas (ver cabeçalho do arquivo)
// ---------------------------------------------------------------------------

export const PUBLIC_FORM_COLUMNS =
  'id, company_id, type, title, description, secure_token, property_id, expires_at, status, is_active, fields_schema, created_at, updated_at';

/** Rota pública de um formulário pelo seu token. */
export function publicFormPath(token: string): string {
  return `/formularios/${token}`;
}

/** O formulário está vigente para o público (ativo, aberto, não expirado)? */
export function isPublicFormAvailable(form: PublicForm, now: Date = new Date()): boolean {
  if (!form.is_active) return false;
  if (form.status !== 'open') return false;
  if (form.expires_at && new Date(form.expires_at).getTime() <= now.getTime()) return false;
  return true;
}

/**
 * Um formulário público pelo seu token seguro, ou null se não existir, não
 * estiver ativo/aberto ou tiver expirado. Não revela qual dos motivos se aplica:
 * a página pública mostra o mesmo "não disponível" em todos.
 */
export async function getPublicFormByToken(token: string): Promise<PublicForm | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('public_forms')
    .select(PUBLIC_FORM_COLUMNS)
    .eq('secure_token', token)
    .eq('is_active', true)
    .eq('status', 'open')
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  const form = data as PublicForm | null;
  if (!form) return null;
  if (!isPublicFormAvailable(form)) return null;
  return form;
}

/** Arquivo anexado pelo visitante em um campo file do formulário. */
export interface PublicFormFileInput {
  /** Chave do campo file (document_type em form_documents). */
  fieldKey: string;
  fileName: string;
  mimeType: string;
}

/** Rota prevista no Storage para um documento de um envio. */
export function formDocumentStoragePath(
  companyId: string,
  submissionId: string,
  fileName: string,
): string {
  const safeName = fileName.replace(/[\\/]+/g, '_');
  return `${companyId}/formularios/${submissionId}/${safeName}`;
}

export interface SubmitPublicFormResult {
  submissionId: string;
}

/**
 * Envia um formulário público. O envio fica com status `received`
 * (nunca com outro estado: é o estado inicial do fluxo). Valida as
 * respostas contra a definição de campos do formulário e exige
 * os arquivos obrigatórios antes de inserir qualquer coisa.
 *
 * DOCUMENTOS: os metadados do arquivo (tipo, nome, rota prevista,
 * mime) são registrados em form_documents. O upload do binário para o
 * bucket `form-documents` é uma pendência aberta (ver migração 016):
 * até o bucket existir, o arquivo capturado fica registrado
 * pelos seus metadados e a revisão mostra o que o cliente declarou.
 */
export async function submitPublicForm(
  token: string,
  values: Record<string, string>,
  files: PublicFormFileInput[],
): Promise<SubmitPublicFormResult> {
  const form = await getPublicFormByToken(token);
  if (!form) throw new Error('Este formulário não está mais disponível.');

  // Validação de respostas: os campos obrigatórios bloqueiam o envio.
  const schema = buildPayloadSchema(form.fields_schema);
  const parsed = schema.safeParse(values);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new Error(
      firstIssue ? `Revise o formulário: ${firstIssue.message}` : 'Revise o formulário.',
    );
  }
  const payload = coercePayloadValues(form.fields_schema, parsed.data);

  // Arquivos obrigatórios: sem o arquivo, o envio não é criado.
  const missing = requiredFileFieldsMissing(
    form.fields_schema,
    Object.fromEntries(files.map((f) => [f.fieldKey, true])),
  );
  if (missing.length > 0) {
    throw new Error(`Falta anexar: ${missing.map((f) => f.label).join(', ')}.`);
  }

  const supabase = requireSupabase();

  // Id gerado no cliente (ver cabeçalho: `anon` não tem SELECT
  // sobre form_submissions e um `.select('id')` falharia).
  const submissionId = crypto.randomUUID();
  const { error: submissionError } = await supabase.from('form_submissions').insert({
    id: submissionId,
    company_id: form.company_id,
    public_form_id: form.id,
    contact_id: null,
    payload,
    status: 'received',
  });
  if (submissionError) throw new Error(errorMessage(submissionError));

  for (const file of files) {
    const { error: documentError } = await supabase.from('form_documents').insert({
      company_id: form.company_id,
      form_submission_id: submissionId,
      document_type: file.fieldKey,
      file_name: file.fileName,
      storage_path: formDocumentStoragePath(form.company_id, submissionId, file.fileName),
      mime_type: file.mimeType || null,
    });
    if (documentError) throw new Error(errorMessage(documentError));
  }

  return { submissionId };
}
