import { describe, expect, it } from 'vitest';
import { inflateSync } from 'node:zlib';
import { PDFDocument } from 'pdf-lib';
import { generatePtamPdf } from '../../../src/features/evaluaciones/services/ptamPdf';
import type { PtamData } from '../../../src/features/evaluaciones/services/ptam';
import type { Comparable, ValuationWithRelations } from '../../../src/features/evaluaciones/types';

/**
 * Generación del PTAM en PDF (Etapa 10).
 *
 * Las comprobaciones de contenido buscan el texto real del PDF
 * (código del inmueble, barrio, valores formateados, marcas
 * BORRADOR/APROBADO): el ayudante pdfText descomprime los flujos y
 * decodifica las cadenas hexadecimales de pdf-lib, así que las
 * cadenas con acentos también se pueden buscar tal cual.
 */

function makeValuation(overrides: Partial<ValuationWithRelations> = {}): ValuationWithRelations {
  return {
    id: 'val-1',
    company_id: 'comp-1',
    property_id: 'prop-1',
    requester_id: 'req-1',
    appraiser_id: 'broker-1',
    purpose: 'sale',
    method: 'comparative',
    market_data: { indice_referencia: 'Indice de ejemplo' },
    conclusion_value: 453333.33,
    conclusion_notes: 'Valor igual al promedio de los comparables ajustados.',
    status: 'done',
    pdf_storage_path: null,
    requested_at: '2026-12-08T10:00:00Z',
    delivered_at: null,
    approved_by: null,
    approved_at: null,
    created_at: '2026-12-08T10:00:00Z',
    updated_at: '2026-12-08T10:00:00Z',
    property_code: 'APT-0001',
    property_title: 'Apartamento 2 dormitorios en el Centro',
    property_address: 'Rua 14 de Julho 1000 · Centro · Campo Grande/MS',
    property_type: 'apartment',
    property_condition: 'good',
    property_total_area_m2: 85,
    property_built_area_m2: 78,
    property_bedrooms: 2,
    requester_name: 'Propietaria de Prueba Uno',
    appraiser_name: 'Carlos Corredor',
    appraiser_creci: '012345/MS',
    approved_by_name: null,
    comparables_count: 3,
    ...overrides,
  };
}

function makeComparable(id: string, overrides: Partial<Comparable> = {}): Comparable {
  return {
    id,
    company_id: 'comp-1',
    valuation_id: 'val-1',
    property_id: null,
    source: 'portal',
    address_neighborhood: 'Centro',
    address_city: 'Campo Grande',
    type: 'apartment',
    total_area_m2: 80,
    built_area_m2: 70,
    bedrooms: 2,
    condition: 'good',
    value: 430000,
    value_per_m2: 6142.86,
    reference_date: '2026-11-20',
    source_url: null,
    notes: null,
    created_at: '2026-12-08T10:00:00Z',
    updated_at: '2026-12-08T10:00:00Z',
    ...overrides,
  };
}

function makePtamData(valuationOverrides: Partial<ValuationWithRelations> = {}): PtamData {
  const valuation = makeValuation(valuationOverrides);
  const comparables = [
    makeComparable('c1', { value: 430000, source: 'portal' }),
    makeComparable('c2', {
      value: 470000,
      source: 'internal',
      bedrooms: 3,
      condition: 'regular',
      total_area_m2: 95,
      built_area_m2: 90,
      value_per_m2: 5222.22,
      reference_date: '2026-11-05',
    }),
    makeComparable('c3', {
      value: 460000,
      source: 'broker',
      condition: 'excellent',
      total_area_m2: 85,
      built_area_m2: 80,
      value_per_m2: 5750,
      reference_date: '2026-11-28',
    }),
  ];
  return {
    valuation,
    status: valuation.approved_at ? 'approved' : 'draft',
    isApproved: Boolean(valuation.approved_at),
    photos: [],
    rows: comparables.map((comparable, index) => {
      const adjusted = [440000, 455000, 465000][index];
      return {
        comparable,
        item: {
          id: `item-${index}`,
          company_id: 'comp-1',
          valuation_id: 'val-1',
          comparable_id: comparable.id,
          description: `Comparable ${index + 1}: valor ajustado.`,
          factor: [1.0233, 0.9681, 1.0109][index],
          adjusted_value: adjusted,
          sort_order: index,
          created_at: '2026-12-08T10:00:00Z',
          updated_at: '2026-12-08T10:00:00Z',
        },
        adjustmentAmount: adjusted - comparable.value,
        adjustedValue: adjusted,
      };
    }),
    totalAdjusted: 1360000,
    averageAdjusted: 453333.33,
    conclusionFormatted: 'R$ 453.333,33',
  };
}

/**
 * Convierte bytes a cadena sin pérdidas (un byte = un punto de
 * código U+0000–U+00FF). NO usar TextDecoder('latin1'): en el estándar
 * WHATWG esa etiqueta es windows-1252 y reasigna los bytes 0x80–0x9F
 * (p. ej. 0x9C -> œ), lo que corrompe los flujos comprimidos.
 */
function bytesToString(bytes: Uint8Array): string {
  let out = '';
  const CHUNK = 8192;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    out += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return out;
}

/**
 * Decodifica las cadenas de texto de un flujo de contenido PDF:
 * pdf-lib escribe el texto como cadenas hexadecimales
 * (`<5054414D...> Tj`) o literales (`(texto) Tj`). Los bytes son
 * WinAnsi: un byte = un punto de código U+0000–U+00FF.
 */
function decodeContentStrings(content: string): string {
  // Cadenas hexadecimales: <4A6F...> -> texto.
  const hexDecoded = content.replace(/<([0-9A-Fa-f\s]+)>/g, (_match, hex: string) => {
    const clean = hex.replace(/\s+/g, '');
    let out = '';
    for (let i = 0; i + 1 < clean.length; i += 2) {
      out += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
    }
    return out;
  });
  // Cadenas literales: (texto con \(escapes\) y \ddd octales) -> texto.
  return hexDecoded.replace(/\((?:\\.|[^()\\])*\)/g, (literal) => {
    const inner = literal.slice(1, -1);
    return inner.replace(/\\([()\\nrtbf])|\\([0-7]{1,3})/g, (_m, simple?: string, octal?: string) => {
      if (octal !== undefined) return String.fromCharCode(parseInt(octal, 8));
      switch (simple) {
        case 'n':
          return '\n';
        case 'r':
          return '\r';
        case 't':
          return '\t';
        case 'b':
          return '\b';
        case 'f':
          return '\f';
        default:
          return simple ?? '';
      }
    });
  });
}

/**
 * Extrae el texto de los flujos del PDF: pdf-lib comprime los flujos
 * de contenido con FlateDecode, así que buscar en los bytes en bruto
 * no encuentra nada. Se descomprime cada flujo `stream...endstream`
 * con zlib y se decodifican sus cadenas de texto.
 */
function pdfText(bytes: Uint8Array): string {
  const raw = bytesToString(bytes);
  const chunks: string[] = [];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(raw)) !== null) {
    const bodyBytes = Uint8Array.from(match[1], (c) => c.charCodeAt(0));
    try {
      chunks.push(decodeContentStrings(bytesToString(inflateSync(bodyBytes))));
    } catch {
      chunks.push(match[1]);
    }
  }
  return chunks.join('\n');
}

describe('generatePtamPdf', () => {
  it('genera un PDF no vacío con cabecera %PDF', async () => {
    const bytes = await generatePtamPdf(makePtamData());
    expect(bytes.length).toBeGreaterThan(1000);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it('el PTAM en borrador lleva la marca BORRADOR y no se presenta como final', async () => {
    const bytes = await generatePtamPdf(makePtamData());
    const text = pdfText(bytes);
    expect(text).toContain('BORRADOR');
    expect(text).toContain('PENDIENTE DE APROBACIÓN');
    expect(text).not.toContain('PTAM APROBADO');
  });

  it('el PTAM en borrador contiene el inmueble, los comparables y el valor', async () => {
    const bytes = await generatePtamPdf(makePtamData());
    const text = pdfText(bytes);
    // Inmueble (código ASCII, sin acentos).
    expect(text).toContain('APT-0001');
    // Comparables: barrio y valores formateados.
    expect(text).toContain('Centro');
    expect(text).toContain('430.000,00');
    expect(text).toContain('470.000,00');
    expect(text).toContain('460.000,00');
    // Memoria de cálculo y valor concluido.
    expect(text).toContain('453.333,33');
    expect(text).toContain('1.360.000,00');
  });

  it('el PTAM aprobado lleva APROBADO con aprobador y fecha, sin marca de borrador', async () => {
    const bytes = await generatePtamPdf(
      makePtamData({
        approved_by: 'user-1',
        approved_at: '2026-12-08T15:00:00Z',
        approved_by_name: 'Mariel Lopez',
      }),
    );
    const text = pdfText(bytes);
    expect(text).toContain('PTAM APROBADO');
    expect(text).toContain('Mariel Lopez');
    expect(text).not.toContain('BORRADOR');
    expect(text).not.toContain('PENDIENTE DE APROBACIÓN');
  });

  it('sin comparables ni cálculo, el PDF lo dice y no inventa valores', async () => {
    const data = makePtamData({ conclusion_value: null });
    data.rows = [];
    data.totalAdjusted = null;
    data.averageAdjusted = null;
    data.conclusionFormatted = '—';
    const bytes = await generatePtamPdf(data);
    const text = pdfText(bytes);
    expect(text).toContain('Sin comparables');
    expect(text).toContain('BORRADOR');
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it('pagina un PTAM largo en varias páginas', async () => {
    const data = makePtamData({
      conclusion_notes:
        'Fundamentación larga de prueba para comprobar la paginación del documento. '.repeat(40),
    });
    const bytes = await generatePtamPdf(data);
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThan(1);
  });
});
