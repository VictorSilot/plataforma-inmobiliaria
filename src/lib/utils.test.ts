import { describe, expect, it } from 'vitest';
import { errorMessage, formatBRL, formatDate, formatDateTime } from './utils';

describe('formatBRL', () => {
  it('formatea valores en reales brasileños', () => {
    expect(formatBRL(3500)).toBe('R$ 3.500,00');
    expect(formatBRL(0)).toBe('R$ 0,00');
    expect(formatBRL(1234.56)).toBe('R$ 1.234,56');
  });

  it('devuelve R$ 0,00 para valores nulos o no numéricos', () => {
    expect(formatBRL(null)).toBe('R$ 0,00');
    expect(formatBRL(undefined)).toBe('R$ 0,00');
    expect(formatBRL(Number.NaN)).toBe('R$ 0,00');
  });
});

describe('formatDate y formatDateTime', () => {
  it('formatea fechas ISO como dd/MM/yyyy', () => {
    expect(formatDate('2026-12-08')).toBe('08/12/2026');
    expect(formatDate(new Date('2026-01-05T10:00:00Z'))).toBe('05/01/2026');
  });

  it('formatea fecha y hora', () => {
    expect(formatDateTime('2026-12-08T14:30:00Z')).toMatch(/^08\/12\/2026 \d{2}:\d{2}$/);
  });

  it('devuelve un guion para valores vacíos o inválidos', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate('no-es-una-fecha')).toBe('—');
    expect(formatDateTime(undefined)).toBe('—');
  });
});

describe('errorMessage', () => {
  it('extrae el mensaje de un Error', () => {
    expect(errorMessage(new Error('falló'))).toBe('falló');
  });

  it('extrae el mensaje de un objeto con message', () => {
    expect(errorMessage({ message: 'error de supabase' })).toBe('error de supabase');
  });

  it('devuelve un mensaje genérico para valores desconocidos', () => {
    expect(errorMessage('texto')).toBe('Ocurrió un error inesperado.');
    expect(errorMessage(null)).toBe('Ocurrió un error inesperado.');
  });
});
