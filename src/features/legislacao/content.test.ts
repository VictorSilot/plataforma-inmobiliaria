import { describe, expect, it } from 'vitest';
import {
  CONTENT_REVIEWED_AT,
  buildChecklistRunSteps,
  buildProcedureRunSteps,
  documentChecklists,
  getChecklistById,
  getLegalEntryById,
  getProcedureById,
  legalEntries,
  legalEntriesByIds,
  normalizeText,
  procedures,
  searchChecklists,
  searchLegalEntries,
  searchProcedures,
} from './content';

describe('normalizeText', () => {
  it('remove acentos e baixa a caixa', () => {
    expect(normalizeText('Locação CONDOMÍNIO')).toBe('locacao condominio');
  });
});

describe('searchLegalEntries', () => {
  it('sem filtros devolve todas as fichas', () => {
    expect(searchLegalEntries()).toHaveLength(legalEntries.length);
    expect(legalEntries.length).toBeGreaterThanOrEqual(15);
  });

  it('busca por texto sem acento encontra a Lei do Inquilinato', () => {
    const results = searchLegalEntries({ query: 'inquilinato' });
    expect(results.map((entry) => entry.id)).toContain('lei-inquilinato-8245');
  });

  it('busca pelo número da lei', () => {
    const results = searchLegalEntries({ query: '8.245' });
    expect(results).toHaveLength(1);
    expect(results[0]?.id).toBe('lei-inquilinato-8245');
  });

  it('exige todos os termos da busca', () => {
    expect(searchLegalEntries({ query: 'lei inquilinato' }).length).toBeGreaterThan(0);
    expect(searchLegalEntries({ query: 'inquilinato inexistente' })).toHaveLength(0);
  });

  it('filtra por tema', () => {
    const results = searchLegalEntries({ tema: 'privacidade' });
    expect(results.map((entry) => entry.id)).toEqual(['lgpd-13709']);
  });

  it('filtra por tipo', () => {
    const results = searchLegalEntries({ tipo: 'orgao' });
    expect(results.map((entry) => entry.id).sort()).toEqual(['cofeci', 'creci-ms']);
  });

  it('filtra só favoritos', () => {
    const results = searchLegalEntries({
      onlyFavorites: true,
      favoriteIds: new Set(['cdc-8078', 'cpc-13105']),
    });
    expect(results.map((entry) => entry.id).sort()).toEqual(['cdc-8078', 'cpc-13105']);
  });

  it('combina texto, tema e favoritos', () => {
    const results = searchLegalEntries({
      query: 'condominio',
      tema: 'condominio',
      onlyFavorites: true,
      favoriteIds: ['lei-condominios-4591'],
    });
    expect(results.map((entry) => entry.id)).toEqual(['lei-condominios-4591']);
  });
});

describe('searchProcedures', () => {
  it('sem filtros devolve todos os procedimentos', () => {
    expect(searchProcedures()).toHaveLength(procedures.length);
    expect(procedures.length).toBeGreaterThanOrEqual(12);
  });

  it('busca por texto sem acento', () => {
    const results = searchProcedures({ query: 'captacao' });
    expect(results.map((procedure) => procedure.id)).toContain('captacao');
  });

  it('filtra por tema locação', () => {
    const results = searchProcedures({ tema: 'locacao' });
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((procedure) => procedure.tema === 'locacao')).toBe(true);
  });

  it('filtra só favoritos', () => {
    const results = searchProcedures({ onlyFavorites: true, favoriteIds: ['financiamento'] });
    expect(results.map((procedure) => procedure.id)).toEqual(['financiamento']);
  });
});

describe('searchChecklists', () => {
  it('sem busca devolve todos os checklists', () => {
    expect(searchChecklists()).toHaveLength(documentChecklists.length);
    expect(documentChecklists.length).toBe(5);
  });

  it('busca por conteúdo dos itens', () => {
    const results = searchChecklists('georreferenciamento');
    expect(results.map((checklist) => checklist.id)).toEqual(['captacao-rural']);
  });
});

describe('integridade do conteúdo', () => {
  it('ids únicos em fichas, procedimentos e checklists', () => {
    const all = [
      ...legalEntries.map((entry) => entry.id),
      ...procedures.map((procedure) => procedure.id),
      ...documentChecklists.map((checklist) => checklist.id),
    ];
    expect(new Set(all).size).toBe(all.length);
  });

  it('toda ficha tem fonte oficial https, revisão e resumo', () => {
    for (const entry of legalEntries) {
      expect(entry.fonteUrl.startsWith('https://')).toBe(true);
      expect(entry.revisadoEm).toBe(CONTENT_REVIEWED_AT);
      expect(entry.resumo.length).toBeGreaterThan(40);
      expect(entry.aplicacaoPratica.length).toBeGreaterThan(40);
      expect(entry.temas.length).toBeGreaterThan(0);
    }
  });

  it('não cita artigos concretos nos resumos', () => {
    for (const entry of legalEntries) {
      expect(`${entry.resumo} ${entry.aplicacaoPratica}`).not.toMatch(/\bart\.?\s*\d+/i);
    }
  });

  it('base legal dos procedimentos aponta para fichas existentes', () => {
    for (const procedure of procedures) {
      expect(procedure.baseLegalIds.length).toBeGreaterThan(0);
      expect(legalEntriesByIds(procedure.baseLegalIds)).toHaveLength(
        procedure.baseLegalIds.length,
      );
      expect(procedure.etapas.length).toBeGreaterThanOrEqual(4);
      expect(procedure.documentos.length).toBeGreaterThanOrEqual(3);
      expect(procedure.errosEvitar.length).toBeGreaterThanOrEqual(3);
      expect(procedure.checklist.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('checklists têm itens com nível de exigência válido', () => {
    for (const checklist of documentChecklists) {
      expect(checklist.itens.length).toBeGreaterThanOrEqual(5);
      const itemIds = checklist.itens.map((item) => item.id);
      expect(new Set(itemIds).size).toBe(itemIds.length);
      for (const item of checklist.itens) {
        expect(['exigido-na-pratica', 'recomendado']).toContain(item.requirement);
      }
    }
  });

  it('getters por id funcionam e devolvem undefined para id desconhecido', () => {
    expect(getLegalEntryById('lgpd-13709')?.numero).toBe('13.709');
    expect(getProcedureById('rescisao')?.titulo).toBe('Rescisão de locação');
    expect(getChecklistById('condominio')?.titulo).toBe('Imóvel em condomínio');
    expect(getLegalEntryById('nao-existe')).toBeUndefined();
    expect(getProcedureById('nao-existe')).toBeUndefined();
    expect(getChecklistById('nao-existe')).toBeUndefined();
  });
});

describe('expedientes (procedure_runs)', () => {
  it('buildProcedureRunSteps gera etapas não concluídas na ordem', () => {
    const procedure = getProcedureById('locacao-nova');
    expect(procedure).toBeDefined();
    const steps = buildProcedureRunSteps(procedure as NonNullable<typeof procedure>);
    expect(steps).toHaveLength(procedure?.etapas.length ?? 0);
    expect(steps.every((step) => step.done === false)).toBe(true);
    expect(steps[0]?.label).toBe(procedure?.etapas[0]);
  });

  it('buildChecklistRunSteps preserva o que já foi recebido', () => {
    const steps = buildChecklistRunSteps([
      { label: 'Matrícula', done: true },
      { label: 'IPTU' },
    ]);
    expect(steps).toEqual([
      { label: 'Matrícula', done: true },
      { label: 'IPTU', done: false },
    ]);
  });
});
