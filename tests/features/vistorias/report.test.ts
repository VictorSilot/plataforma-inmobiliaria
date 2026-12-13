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
    general_notes: 'Imóvel entregue em bom estado geral.',
    pdf_storage_path: null,
    confirmed_by_owner_name: 'María Proprietária de Teste',
    confirmed_by_owner_at: '2025-12-01T11:00:00Z',
    confirmed_by_tenant_name: 'João Locatário de Teste',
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
    room: 'Cozinha',
    element: 'Torneira',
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
  it('gera um PDF não vazio com cabeçalho %PDF para uma vistoria de entrada', async () => {
    const bytes = await buildInspectionReportPdf({
      inspection: inspection(),
      items: [
        item({ id: 'i1', element: 'Torneira', condition: 'good', photo_storage_paths: ['pendiente/grifo.jpg'] }),
        item({
          id: 'i2',
          room: 'Banheiro',
          element: 'Paredes',
          condition: 'regular',
          description: 'Mancha preexistente junto ao chuveiro.',
          photo_storage_paths: ['pendiente/mancha.jpg'],
        }),
      ],
      companyName: 'Imobiliária Demo',
      propertyTitle: 'Casa de teste para locação',
      propertyCode: 'CAS-9007',
      rentalLabel: 'CAS-9007 · João Locatário de Teste',
      inspectorName: 'Carlos Corretor',
    });
    expect(bytes.length).toBeGreaterThan(500);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it('gera um PDF com a comparação entrada/saída e as diferenças marcadas', async () => {
    const entry = inspection();
    const exit = inspection({
      id: 'insp-2',
      type: 'exit',
      inspection_date: '2026-11-28T10:00:00Z',
      confirmed_by_owner_name: null,
      confirmed_by_owner_at: null,
      confirmed_by_tenant_name: null,
      confirmed_by_tenant_at: null,
      general_notes: 'Vários itens mudaram em relação à entrada.',
    });
    const entryItems = [
      item({ id: 'e1', element: 'Paredes', condition: 'good' }),
      item({ id: 'e2', element: 'Torneira', condition: 'good' }),
    ];
    const exitItems = [
      item({ id: 's1', inspection_id: 'insp-2', element: 'Paredes', condition: 'damaged', description: 'Marca nova.' }),
      item({
        id: 's2',
        inspection_id: 'insp-2',
        element: 'Torneira',
        condition: 'regular',
        description: 'Vazamento leve.',
        comparison_note: 'Desgaste normal.',
      }),
    ];
    const summary = compareInspections(entryItems, exitItems);
    expect(summary.changed).toBe(2);

    const bytes = await buildInspectionReportPdf({
      inspection: exit,
      items: exitItems,
      companyName: 'Imobiliária Demo',
      propertyTitle: 'Casa de teste para locação',
      propertyCode: 'CAS-9007',
      rentalLabel: 'CAS-9007 · João Locatário de Teste',
      inspectorName: 'Carlos Corretor',
      comparison: { entryInspection: entry, summary },
    });
    expect(bytes.length).toBeGreaterThan(500);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it('gera várias páginas para um relatório longo', async () => {
    const manyItems = Array.from({ length: 40 }, (_, i) =>
      item({
        id: `i${i}`,
        room: i % 2 === 0 ? 'Cozinha' : 'Banheiro',
        element: `Elemento ${i + 1}`,
        condition: i % 3 === 0 ? 'regular' : 'good',
        description: `Descrição longa do item ${i + 1} para verificar a paginação do relatório gerado. `.repeat(2),
      }),
    );
    const bytes = await buildInspectionReportPdf({
      inspection: inspection(),
      items: manyItems,
      companyName: 'Imobiliária Demo',
      propertyTitle: 'Casa de teste para locação',
      propertyCode: 'CAS-9007',
      rentalLabel: null,
      inspectorName: null,
    });
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThan(1);
  });

  it('gera um PDF embora a vistoria não tenha itens', async () => {
    const bytes = await buildInspectionReportPdf({
      inspection: inspection({ general_notes: null }),
      items: [],
      companyName: 'Imobiliária Demo',
      propertyTitle: 'Casa de teste para locação',
      propertyCode: 'CAS-9007',
      rentalLabel: null,
      inspectorName: null,
    });
    expect(bytes.length).toBeGreaterThan(0);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
  });
});
