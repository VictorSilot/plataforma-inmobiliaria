import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

/** Formata um valor numérico como moeda brasileira (BRL). */
export function formatBRL(value: number | null | undefined): string {
  const formatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  if (value === null || value === undefined || Number.isNaN(value)) return formatter.format(0);
  return formatter.format(value);
}

/** Converte um valor para Date. Datas sem hora (YYYY-MM-DD) são interpretadas
 * como dia de calendário local, não como meia-noite UTC: em UTC-4, '2026-12-08'
 * como UTC mostraria 07/12/2026. Datas com hora seguem a conversão
 * normal para o fuso local. */
function toDate(value: string | Date): Date {
  if (typeof value !== 'string') return value;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) {
    return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
  }
  return new Date(value);
}

/** Formata uma data ISO ou Date como dd/MM/yyyy (America/Campo_Grande). */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return '—';
  return format(date, 'dd/MM/yyyy', { locale: ptBR });
}

/** Formata uma data/hora ISO ou Date como dd/MM/yyyy HH:mm. */
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return '—';
  return format(date, 'dd/MM/yyyy HH:mm', { locale: ptBR });
}

/** Extrai uma mensagem legível de um erro desconhecido (Supabase ou outro). */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return 'Ocorreu um erro inesperado.';
}

/** Junta classes CSS ignorando valores falsy. */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}
