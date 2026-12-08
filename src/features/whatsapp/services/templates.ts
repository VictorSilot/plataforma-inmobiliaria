/**
 * Plantillas de mensajes (Etapa 14).
 *
 * Las plantillas usan variables con la forma {{nombre}}, {{inmueble}},
 * {{valor}}… que se sustituyen con datos reales del sistema al enviar.
 * Solo plantillas aprobadas por Meta se usan para mensajes iniciados
 * por la empresa fuera de la ventana de 24 h (arquitectura §10.3);
 * mientras no haya cuenta de WhatsApp Business, las plantillas solo
 * se usan en modo simulación.
 */
import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { MessageChannel, MessageTemplate } from '../types';

type SupabaseClient = ReturnType<typeof requireSupabase>;

const VARIABLE_PATTERN = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

/** Extrae las variables {{...}} de un cuerpo de plantilla (sin duplicados, en orden). */
export function extractVariables(body: string): string[] {
  const found: string[] = [];
  for (const match of body.matchAll(VARIABLE_PATTERN)) {
    if (!found.includes(match[1])) found.push(match[1]);
  }
  return found;
}

export interface RenderResult {
  text: string;
  /** Variables de la plantilla que no recibieron valor. */
  missing: string[];
}

/**
 * Sustituye las variables de una plantilla con valores reales.
 * Las variables sin valor se dejan como {{variable}} y se devuelven
 * en `missing`: nunca se inventa un valor para rellenarlas.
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

/** Valores de ejemplo (claramente de prueba) para la vista previa de una plantilla. */
export const TEMPLATE_PREVIEW_VALUES: Record<string, string> = {
  nombre: 'Cliente de Prueba',
  inmueble: 'APT-9001 — Apartamento de prueba en el centro',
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
  if (error) throw new Error(`No se pudieron cargar las plantillas: ${errorMessage(error)}`);
  return (data ?? []) as MessageTemplate[];
}

export async function createTemplate(
  companyId: string,
  input: CreateTemplateInput,
): Promise<MessageTemplate> {
  const name = input.name.trim();
  const body = input.body.trim();
  if (!name) throw new Error('El nombre de la plantilla es obligatorio.');
  if (!body) throw new Error('El cuerpo de la plantilla es obligatorio.');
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
  if (error) throw new Error(`No se pudo crear la plantilla: ${errorMessage(error)}`);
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
  if (error) throw new Error(`No se pudo actualizar la plantilla: ${errorMessage(error)}`);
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
  if (error) throw new Error(`No se pudo cargar la plantilla: ${errorMessage(error)}`);
  return (data as MessageTemplate | null) ?? null;
}
