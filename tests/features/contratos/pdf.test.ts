import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { generateContractPdf } from '../../../src/features/contratos/services/pdf';

const SHORT_BODY =
  'Inquilino: María de Prueba.\nInmueble: Rua Brasil 616, Centro, Campo Grande - MS.\nValor del alquiler: R$ 1.800,00.';

describe('generateContractPdf', () => {
  it('gera um PDF não vazio com cabeçalho %PDF em espanhol', async () => {
    const bytes = await generateContractPdf({
      title: 'Contrato de alquiler — APT-9001 — María de Prueba',
      templateName: 'Plantilla de ejemplo — alquiler',
      language: 'es',
      body: SHORT_BODY,
      version: 1,
    });
    expect(bytes.length).toBeGreaterThan(500);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBe(1);
  });

  it('gera um PDF em português sem falhar com acentos', async () => {
    const bytes = await generateContractPdf({
      title: 'Contrato de aluguel — APT-9001 — João Proprietário',
      templateName: 'Modelo de exemplo — aluguel',
      language: 'pt',
      body: 'Locatário: João Proprietário.\nImóvel: Rua Brasil 616, Centro, Campo Grande - MS.\nValor do aluguel: R$ 1.800,00.\nObservação: ção ãõ é.',
      version: 2,
    });
    expect(bytes.length).toBeGreaterThan(500);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBe(1);
  });

  it('pagina um corpo longo em várias páginas', async () => {
    const paragraph =
      'Cláusula de ejemplo con texto largo para comprobar la paginación del documento generado. '.repeat(12);
    const longBody = Array.from({ length: 12 }, (_, i) => `Párrafo ${i + 1}: ${paragraph}`).join('\n\n');
    const bytes = await generateContractPdf({
      title: 'Contrato largo de prueba',
      templateName: 'Plantilla de ejemplo',
      language: 'es',
      body: longBody,
      version: 1,
    });
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThan(1);
  });

  it('gera um PDF mesmo que o corpo esteja vazio', async () => {
    const bytes = await generateContractPdf({
      title: 'Contrato vacío de prueba',
      templateName: 'Plantilla de ejemplo',
      language: 'es',
      body: '',
      version: 1,
    });
    expect(bytes.length).toBeGreaterThan(0);
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBe(1);
  });
});
