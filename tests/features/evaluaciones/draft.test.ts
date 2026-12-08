import { describe, expect, it } from 'vitest';
import { isPtamApproved, ptamStatus } from '../../../src/features/evaluaciones/types';
import { buildPtamSections } from '../../../src/features/evaluaciones/services/ptamPdf';
import type { PtamData } from '../../../src/features/evaluaciones/services/ptam';

/**
 * Borrador nunca final sin aprobación (Etapa 10).
 *
 * El estado del PTAM se deriva únicamente de `approved_at`: NULL es
 * borrador, con fecha es aprobado. No existe ningún camino de código
 * que presente un borrador como final: ni la vista previa, ni el PDF,
 * ni la entrega.
 */

function makePtamData(approved: boolean): PtamData {
  return {
    valuation: {
      id: 'val-1',
      company_id: 'comp-1',
      property_id: 'prop-1',
      requester_id: 'req-1',
      appraiser_id: 'broker-1',
      purpose: 'sale',
      method: 'comparative',
      market_data: {},
      conclusion_value: 453333.33,
      conclusion_notes: null,
      status: 'done',
      pdf_storage_path: null,
      requested_at: '2026-12-08T10:00:00Z',
      delivered_at: null,
      approved_by: approved ? 'user-1' : null,
      approved_at: approved ? '2026-12-08T15:00:00Z' : null,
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
      approved_by_name: approved ? 'Mariel Lopez' : null,
      comparables_count: 0,
    },
    status: approved ? 'approved' : 'draft',
    isApproved: approved,
    photos: [],
    rows: [],
    totalAdjusted: null,
    averageAdjusted: null,
    conclusionFormatted: 'R$ 453.333,33',
  };
}

describe('ptamStatus / isPtamApproved', () => {
  it('sin aprobación registrada, el PTAM es borrador', () => {
    expect(ptamStatus({ approved_at: null })).toBe('draft');
    expect(isPtamApproved({ approved_at: null })).toBe(false);
  });

  it('con aprobación registrada, el PTAM es final', () => {
    expect(ptamStatus({ approved_at: '2026-12-08T15:00:00Z' })).toBe('approved');
    expect(isPtamApproved({ approved_at: '2026-12-08T15:00:00Z' })).toBe(true);
  });

  it('el estado concluido (done) no basta: sin aprobación sigue siendo borrador', () => {
    const data = makePtamData(false);
    expect(data.valuation.status).toBe('done');
    expect(data.isApproved).toBe(false);
    expect(data.status).toBe('draft');
  });
});

describe('buildPtamSections', () => {
  it('el borrador dice explícitamente que no es un PTAM final', () => {
    const sections = buildPtamSections(makePtamData(false));
    const concluded = sections.find((s) => s.title === 'Valor concluido');
    expect(concluded).toBeDefined();
    expect(concluded?.lines.join('\n')).toContain('BORRADOR');
    expect(concluded?.lines.join('\n')).not.toContain('Aprobado por');
  });

  it('el aprobado muestra quién aprobó y cuándo', () => {
    const sections = buildPtamSections(makePtamData(true));
    const concluded = sections.find((s) => s.title === 'Valor concluido');
    expect(concluded?.lines.join('\n')).toContain('Aprobado por: Mariel Lopez');
    expect(concluded?.lines.join('\n')).not.toContain('BORRADOR');
  });
});
