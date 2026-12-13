/**
 * Modelos de mensagens (Etapa 14).
 *
 * Os modelos usam variáveis na forma {{nombre}}, {{inmueble}},
 * {{valor}}… que são substituídas por dados reais do sistema ao enviar.
 * Somente modelos aprovados pela Meta são usados para mensagens iniciadas
 * pela empresa fora da janela de 24 h (arquitetura §10.3);
 * enquanto não houver conta do WhatsApp Business, os modelos só
 * são usados em modo simulação.
 */
import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { MessageChannel, MessageTemplate } from '../types';

type SupabaseClient = ReturnType<typeof requireSupabase>;

const VARIABLE_PATTERN = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

/** Extrai as variáveis {{...}} de um corpo de modelo (sem duplicados, em ordem). */
export function extractVariables(body: string): string[] {
  const found: string[] = [];
  for (const match of body.matchAll(VARIABLE_PATTERN)) {
    if (!found.includes(match[1])) found.push(match[1]);
  }
  return found;
}

export interface RenderResult {
  text: string;
  /** Variáveis do modelo que não receberam valor. */
  missing: string[];
}

/**
 * Substitui as variáveis de um modelo por valores reais.
 * As variáveis sem valor são mantidas como {{variable}} e retornadas
 * em `missing`: nunca se inventa um valor para preenchê-las.
 */
export function renderTemplate(
  body: string,
  variables: Record<string, string | number | null | undefined>,
): RenderResult {
  const missing: string[] = [];
  const text = body.replace(VARIABLE_PATTERN, (whole, name: string) => {
    const value = variables[name];
    if (value === null || value === undefined || value === '') {
      if (!missing.includes(name)) missing.push(name);
      return whole;
    }
    return String(value);
  });
  return { text, missing };
}

/** Valores de exemplo (claramente de teste) para a prévia de um modelo. */
export const TEMPLATE_PREVIEW_VALUES: Record<string, string> = {
  nombre: 'Cliente de Teste',
  inmueble: 'APT-9001 — Apartamento de teste no centro',
  valor: 'R$ 2.000,00',
  vencimiento: '10/03/2026',
  referencia: '2026-03',
  fecha: '15/12/2026',
  hora: '10:00',
};

export interface CreateTemplateInput {
  name: string;
  channel: MessageChannel;
  subject?: string;
  body: string;
}

export async function listTemplates(companyId: string): Promise<MessageTemplate[]> {
  const supabase: SupabaseClient = requireSupabase();
  const { data, error } = await supabase
    .from('message_templates')
    .select('*')
    .eq('company_id', companyId)
    .order('name', { ascending: true });
  if (error) throw new Error(`Não foi possível carregar os modelos: ${errorMessage(error)}`);
  return (data ?? []) as MessageTemplate[];
}

export async function createTemplate(
  companyId: string,
  input: CreateTemplateInput,
): Promise<MessageTemplate> {
  const name = input.name.trim();
  const body = input.body.trim();
  if (!name) throw new Error('O nome do modelo é obrigatório.');
  if (!body) throw new Error('O corpo do modelo é obrigatório.');
  const supabase: SupabaseClient = requireSupabase();
  const { data, error } = await supabase
    .from('message_templates')
    .insert({
      company_id: companyId,
      name,
      channel: input.channel,
      subject: input.subject?.trim() || null,
      body,
      is_active: true,
    })
    .select('*')
    .single();
  if (error) throw new Error(`Não foi possível criar o modelo: ${errorMessage(error)}`);
  return data as MessageTemplate;
}

export async function setTemplateActive(
  companyId: string,
  templateId: string,
  isActive: boolean,
): Promise<void> {
  const supabase: SupabaseClient = requireSupabase();
  const { error } = await supabase
    .from('message_templates')
    .update({ is_active: isActive })
    .eq('company_id', companyId)
    .eq('id', templateId);
  if (error) throw new Error(`Não foi possível atualizar o modelo: ${errorMessage(error)}`);
}

export async function getTemplate(
  companyId: string,
  templateId: string,
): Promise<MessageTemplate | null> {
  const supabase: SupabaseClient = requireSupabase();
  const { data, error } = await supabase
    .from('message_templates')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', templateId)
    .maybeSingle();
  if (error) throw new Error(`Não foi possível carregar o modelo: ${errorMessage(error)}`);
  return (data as MessageTemplate | null) ?? null;
}
