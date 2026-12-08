import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { buildInspectionReportPdf } from '../../../src/features/vistorias/services/report';
import { compareInspections } from '../../../src/features/vistorias/services/comparison';
import type { Inspection, InspectionItem } from '../../../src/features/vistorias/types';

function inspection(overrides: Partial<Inspection> = {}): Inspection {
  return {
    id: 'insp-1',
    company_id: 'comp-1',
    property_id: 'prop-1',
    rental_contract_id: 'rent-1',
    type: 'entry',
    inspector_id: 'user-1',
    inspection_date: '2025-12-01T10:00:00Z',
    status: 'done',
    general_notes: 'Inmueble entregado en buen estado general.',
    pdf_storage_path: null,
    confirmed_by_owner_name: 'María Propietaria de Prueba',
    confirmed_by_owner_at: '2025-12-01T11:00:00Z',
    confirmed_by_tenant_name: 'João Inquilino de Prueba',
    confirmed_by_tenant_at: '2025-12-01T11:05:00Z',
    confirmed_by_inspector_name: 'Carlos Corretor',
    confirmed_by_inspector_at: '2025-12-01T11:00:00Z',
    created_at: '2025-12-01T10:00:00Z',
    updated_at: '2025-12-01T10:00:00Z',
    ...overrides,
  };
}

function item(overrides: Partial<InspectionItem> & { id: string }): InspectionItem {
  return {
    company_id: 'comp-1',
    inspection_id: 'insp-1',
    room: 'Cocina',
    element: 'Grifo',
    condition: 'good',
    description: null,
    photo_storage_paths: [],
    comparison_note: null,
    created_at: '2025-12-01T10:00:00Z',
    updated_at: '2025-12-01T10:00:00Z',
    ...overrides,
  };
}

describe('buildInspectionReportPdf', () => {
  it('genera un PDF no vacío con cabecera %PDF para una vistoria de entrada', async () => {
    const bytes = await buildInspectionReportPdf({
      inspection: inspection(),
      items: [
        item({ id: 'i1', element: 'Grifo', condition: 'good', photo_storage_paths: ['pendiente/grifo.jpg'] }),
        item({
          id: 'i2',
          room: 'Baño',
          element: 'Paredes',
          condition: 'regular',
          description: 'Mancha preexistente junto a la ducha.',
          photo_storage_paths: ['pendiente/mancha.jpg'],
        }),
      ],
      companyName: 'Inmobiliaria Demo',
      propertyTitle: 'Casa de prueba en alquiler',
      propertyCode: 'CAS-9007',
      rentalLabel: 'CAS-9007 · João Inquilino de Prueba',
      inspectorName: 'Carlos Corretor',
    });
    expect(bytes.length).toBeGreaterThan(500);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it('genera un PDF con la comparación entrada/salida y las diferencias marcadas', async () => {
    const entry = inspection();
    const exit = inspection({
      id: 'insp-2',
      type: 'exit',
      inspection_date: '2026-11-28T10:00:00Z',
      confirmed_by_owner_name: null,
      confirmed_by_owner_at: null,
      confirmed_by_tenant_name: null,
      confirmed_by_tenant_at: null,
      general_notes: 'Varios ítems cambiaron respecto a la entrada.',
    });
    const entryItems = [
      item({ id: 'e1', element: 'Paredes', condition: 'good' }),
      item({ id: 'e2', element: 'Grifo', condition: 'good' }),
    ];
    const exitItems = [
      item({ id: 's1', inspection_id: 'insp-2', element: 'Paredes', condition: 'damaged', description: 'Marca nueva.' }),
      item({
        id: 's2',
        inspection_id: 'insp-2',
        element: 'Grifo',
        condition: 'regular',
        description: 'Goteo leve.',
        comparison_note: 'Desgaste normal.',
      }),
    ];
    const summary = compareInspections(entryItems, exitItems);
    expect(summary.changed).toBe(2);

    const bytes = await buildInspectionReportPdf({
      inspection: exit,
      items: exitItems,
      companyName: 'Inmobiliaria Demo',
      propertyTitle: 'Casa de prueba en alquiler',
      propertyCode: 'CAS-9007',
      rentalLabel: 'CAS-9007 · João Inquilino de Prueba',
      inspectorName: 'Carlos Corretor',
      comparison: { entryInspection: entry, summary },
    });
    expect(bytes.length).toBeGreaterThan(500);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it('pagina un informe largo en varias páginas', async () => {
    const manyItems = Array.from({ length: 40 }, (_, i) =>
      item({
        id: `i${i}`,
        room: i % 2 === 0 ? 'Cocina' : 'Baño',
        element: `Elemento ${i + 1}`,
        condition: i % 3 === 0 ? 'regular' : 'good',
        description: `Descripción larga del ítem ${i + 1} para comprobar la paginación del informe generado. `.repeat(2),
      }),
    );
    const bytes = await buildInspectionReportPdf({
      inspection: inspection(),
      items: manyItems,
      companyName: 'Inmobiliaria Demo',
      propertyTitle: 'Casa de prueba en alquiler',
      propertyCode: 'CAS-9007',
      rentalLabel: null,
      inspectorName: null,
    });
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThan(1);
  });

  it('genera un PDF aunque la vistoria no tenga ítems', async () => {
    const bytes = await buildInspectionReportPdf({
      inspection: inspection({ general_notes: null }),
      items: [],
      companyName: 'Inmobiliaria Demo',
      propertyTitle: 'Casa de prueba en alquiler',
      propertyCode: 'CAS-9007',
      rentalLabel: null,
      inspectorName: null,
    });
    expect(bytes.length).toBeGreaterThan(0);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
  });
});
