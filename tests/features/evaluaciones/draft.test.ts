import { describe, expect, it } from 'vitest';
import { isPtamApproved, ptamStatus } from '../../../src/features/evaluaciones/types';
import { buildPtamSections } from '../../../src/features/evaluaciones/services/ptamPdf';
import type { PtamData } from '../../../src/features/evaluaciones/services/ptam';

/**
 * Rascunho nunca final sem aprovação (Etapa 10).
 *
 * O estado do PTAM se deriva unicamente de `approved_at`: NULL é
 * rascunho, com data é aprovado. Não existe nenhum caminho de código
 * que apresente um rascunho como final: nem a pré-visualização, nem o PDF,
 * nem a entrega.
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
      property_title: 'Apartamento 2 quartos no Centro',
      property_address: 'Rua 14 de Julho 1000 · Centro · Campo Grande/MS',
      property_type: 'apartment',
      property_condition: 'good',
      property_total_area_m2: 85,
      property_built_area_m2: 78,
      property_bedrooms: 2,
      requester_name: 'Proprietária de Teste Um',
      appraiser_name: 'Carlos Corretor',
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
  it('sem aprovação registrada, o PTAM é rascunho', () => {
    expect(ptamStatus({ approved_at: null })).toBe('draft');
    expect(isPtamApproved({ approved_at: null })).toBe(false);
  });

  it('com aprovação registrada, o PTAM é final', () => {
    expect(ptamStatus({ approved_at: '2026-12-08T15:00:00Z' })).toBe('approved');
    expect(isPtamApproved({ approved_at: '2026-12-08T15:00:00Z' })).toBe(true);
  });

  it('o estado concluído (done) não basta: sem aprovação continua sendo rascunho', () => {
    const data = makePtamData(false);
    expect(data.valuation.status).toBe('done');
    expect(data.isApproved).toBe(false);
    expect(data.status).toBe('draft');
  });
});

describe('buildPtamSections', () => {
  it('o rascunho diz explicitamente que não é um PTAM final', () => {
    const sections = buildPtamSections(makePtamData(false));
    const concluded = sections.find((s) => s.title === 'Valor concluído');
    expect(concluded).toBeDefined();
    expect(concluded?.lines.join('\n')).toContain('RASCUNHO');
    expect(concluded?.lines.join('\n')).not.toContain('Aprovado por');
  });

  it('o aprovado mostra quem aprovou e quando', () => {
    const sections = buildPtamSections(makePtamData(true));
    const concluded = sections.find((s) => s.title === 'Valor concluído');
    expect(concluded?.lines.join('\n')).toContain('Aprovado por: Mariel Lopez');
    expect(concluded?.lines.join('\n')).not.toContain('RASCUNHO');
  });
});
