import { describe, expect, it } from 'vitest';
import {
  CRECI_CATALOGO,
  CRECI_MS_FONTE_URL,
  CRECI_REVISAO_AVISO,
  buscarModeloCreci,
  instanciarModeloCreci,
} from './creciCatalog';

const IDS_ESPERADOS = [
  'administracao-imoveis',
  'intermediacao-compra',
  'intermediacao-venda',
  'intermediacao-locacao',
  'locacao-residencial-com-fiador',
  'locacao-residencial-sem-garantia',
  'locacao-comercial',
  'parceria',
  'autorizacao-parceria-construtora',
  'proposta-locacao',
  'carta-proposta-compra',
  'comunicado-reajuste-aluguel',
  'ficha-inquilino-fiador',
  'auto-vistoria',
  'termo-vistoria',
  'controle-visitas',
  'prestacao-servicos-corretagem',
];

function marcadoresDoTexto(texto: string): string[] {
  const encontrados: string[] = [];
  for (const match of texto.matchAll(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g)) {
    const chave = match[1];
    if (chave && !encontrados.includes(chave)) encontrados.push(chave);
  }
  return encontrados;
}

describe('catálogo CRECI-MS', () => {
  it('tem os 42 modelos do portal (17 da seção 12 + 25 da Etapa 21), com ids únicos', () => {
    expect(CRECI_CATALOGO).toHaveLength(42);
    expect(new Set(CRECI_CATALOGO.map((entry) => entry.id)).size).toBe(42);
    for (const id of IDS_ESPERADOS) {
      expect(CRECI_CATALOGO.some((entry) => entry.id === id)).toBe(true);
    }
    for (const entry of CRECI_CATALOGO) {
      expect(entry.fonteArquivoUrl).toMatch(
        /^https:\/\/crecims\.gov\.br\/docs\/modelosdecontratos\/[a-z0-9_]+\.pdf$/,
      );
      expect(entry.modelo).toContain(entry.fonteArquivoUrl);
    }
  });

  it('todo item é referência para revisão, com fonte no portal do CRECI-MS', () => {
    for (const entry of CRECI_CATALOGO) {
      expect(entry.status).toBe('referencia_para_revisao');
      expect(entry.fonteUrl).toBe(CRECI_MS_FONTE_URL);
      expect(entry.titulo.trim()).not.toBe('');
      expect(entry.tituloNoPortal.trim()).not.toBe('');
      expect(entry.finalidade.trim()).not.toBe('');
      expect(entry.partes.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('todo modelo é só estrutura marcada para revisão, sem afirmar validade', () => {
    for (const entry of CRECI_CATALOGO) {
      expect(entry.modelo).toContain(CRECI_REVISAO_AVISO);
      expect(entry.modelo).toContain('[REVISAR/APROVAR ANTES DE USO COMERCIAL]');
      expect(entry.modelo).toContain(entry.titulo.toUpperCase());
      expect(entry.modelo).toContain('Cláusula 1ª');
      expect(entry.modelo).toContain('Assinaturas:');
      // Nenhum texto pode se apresentar como juridicamente válido/aprovado.
      expect(entry.modelo.toLowerCase()).not.toContain('validade jurídica garantida');
      expect(entry.modelo.toLowerCase()).not.toContain('modelo aprovado');
    }
  });

  it('camposVariaveis é exatamente o conjunto de marcadores do modelo', () => {
    for (const entry of CRECI_CATALOGO) {
      expect([...entry.camposVariaveis].sort()).toEqual(marcadoresDoTexto(entry.modelo).sort());
      expect(entry.camposVariaveis).toContain('cidade');
      expect(entry.camposVariaveis).toContain('data_assinatura');
    }
  });

  it('buscarModeloCreci encontra por id e devolve null para id desconhecido', () => {
    expect(buscarModeloCreci('locacao-comercial')?.titulo).toBe('Contrato de Locação Comercial');
    expect(buscarModeloCreci('nao-existe')).toBeNull();
  });
});

describe('instanciarModeloCreci', () => {
  it('substitui os marcadores pelos dados e não deixa faltantes', () => {
    const entry = buscarModeloCreci('controle-visitas');
    expect(entry).not.toBeNull();
    const dados = Object.fromEntries(
      (entry?.camposVariaveis ?? []).map((campo) => [campo, `valor-${campo}`]),
    );
    const instancia = instanciarModeloCreci('controle-visitas', dados);
    expect(instancia.modeloId).toBe('controle-visitas');
    expect(instancia.status).toBe('referencia_para_revisao');
    expect(instancia.faltantes).toEqual([]);
    expect(instancia.texto).not.toMatch(/\{\{/);
    expect(instancia.texto).toContain('valor-visitante_nome');
    // Instanciar não aprova o modelo: o aviso de revisão permanece.
    expect(instancia.texto).toContain('[REVISAR/APROVAR ANTES DE USO COMERCIAL]');
  });

  it('mantém {{nome}} e lista como faltante o que não foi informado', () => {
    const instancia = instanciarModeloCreci('proposta-locacao', {
      proponente_nome: 'Maria Exemplo',
      valor_aluguel_proposto: 1500,
      garantia_proposta: '   ',
      cidade: null,
    });
    expect(instancia.texto).toContain('Maria Exemplo');
    expect(instancia.texto).toContain('1500');
    expect(instancia.texto).toContain('{{garantia_proposta}}');
    expect(instancia.texto).toContain('{{cidade}}');
    expect(instancia.faltantes).toContain('garantia_proposta');
    expect(instancia.faltantes).toContain('cidade');
    expect(instancia.faltantes).not.toContain('proponente_nome');
    // Faltantes sem duplicatas, mesmo com o marcador repetido no texto.
    expect(new Set(instancia.faltantes).size).toBe(instancia.faltantes.length);
  });

  it('aceita o próprio item do catálogo', () => {
    const entry = CRECI_CATALOGO[0];
    expect(entry).toBeDefined();
    const instancia = instanciarModeloCreci(entry as NonNullable<typeof entry>, {
      proprietario_nome: 'João Exemplo',
    });
    expect(instancia.texto).toContain('João Exemplo');
  });

  it('lança erro para id desconhecido', () => {
    expect(() => instanciarModeloCreci('modelo-inexistente', {})).toThrow(
      /não encontrado no catálogo/,
    );
  });
});

describe('fields_schema de importação CRECI-MS (Etapa 21)', () => {
  it('exclui variáveis automáticas e tipa os campos digitados', async () => {
    const { creciFieldsSchema, buscarModeloCreci: buscar } = await import('./creciCatalog');
    const locacao = buscar('locacao-residencial-com-fiador');
    expect(locacao).not.toBeNull();
    const schema = creciFieldsSchema(locacao as NonNullable<typeof locacao>);
    const keys = schema.map((f) => f.key);
    expect(keys).not.toContain('locador_nome');
    expect(keys).not.toContain('fiador_nome');
    expect(keys).not.toContain('data_assinatura');
    expect(schema.find((f) => f.key === 'prazo_meses')?.type).toBe('number');
    expect(schema.find((f) => f.key === 'data_inicio')?.type).toBe('date');
  });
});
