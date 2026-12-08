import { format } from 'date-fns';
import { es } from 'date-fns/locale';

/** Formatea un valor numerico como moneda brasileña (BRL). */
export function formatBRL(value: number | null | undefined): string {
  const formatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  if (value === null || value === undefined || Number.isNaN(value)) return formatter.format(0);
  return formatter.format(value);
}

/** Formatea una fecha ISO o Date como dd/MM/yyyy (America/Campo_Grande). */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return format(date, 'dd/MM/yyyy', { locale: es });
}

/** Formatea una fecha/hora ISO o Date como dd/MM/yyyy HH:mm. */
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return format(date, 'dd/MM/yyyy HH:mm', { locale: es });
}

/** Extrae un mensaje legible de un error desconocido (Supabase u otro). */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return 'Ocurrió un error inesperado.';
}

/** Une clases CSS ignorando valores falsy. */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}
