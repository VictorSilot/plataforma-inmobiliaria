import { format } from 'date-fns';
import { es } from 'date-fns/locale';

/** Formatea un valor numerico como moneda brasileña (BRL). */
export function formatBRL(value: number | null | undefined): string {
  const formatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  if (value === null || value === undefined || Number.isNaN(value)) return formatter.format(0);
  return formatter.format(value);
}

/** Convierte un valor a Date. Las fechas sin hora (YYYY-MM-DD) se interpretan
 * como día calendario local, no como medianoche UTC: en UTC-4, '2026-12-08'
 * como UTC mostraría el 07/12/2026. Las fechas con hora siguen la conversión
 * normal a la zona local. */
function toDate(value: string | Date): Date {
  if (typeof value !== 'string') return value;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) {
    return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
  }
  return new Date(value);
}

/** Formatea una fecha ISO o Date como dd/MM/yyyy (America/Campo_Grande). */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return '—';
  return format(date, 'dd/MM/yyyy', { locale: es });
}

/** Formatea una fecha/hora ISO o Date como dd/MM/yyyy HH:mm. */
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = toDate(value);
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
