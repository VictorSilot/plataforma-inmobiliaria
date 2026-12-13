import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  composeLaudoText,
  generateLaudoPdf,
  type GenerateLaudoPdfInput,
} from '../../../src/features/pericias/services/laudo';

function makeInput(overrides: Partial<GenerateLaudoPdfInput> = {}): GenerateLaudoPdfInput {
  return {
    caseNumber: '0001234-56.2026.8.12.0001',
    court: 'Tribunal de Justiça de Mato Grosso do Sul',
    vara: '1ª Vara Cível',
    comarca: 'Campo Grande - MS',
    object: 'Avaliação do valor de mercado do imóvel CAS-9007.',
    appointmentDate: '2026-11-20',
    plaintiffName: 'Maria Proprietária de Teste',
    defendantName: 'João Inquilino de Teste',
    plaintiffLawyerName: 'Ana Advogada de Teste',
    defendantLawyerName: 'Bruno Advogado de Teste',
    expertName: 'Carlos Corretor (CRECI 012345-MS)',
    feesValue: 3500,
    feesStatusLabel: 'Pendente',
    questions: [
      {
        askedByLabel: 'Autor',
        question: 'Qual é o valor de mercado atual do imóvel?',
        answer: null,
      },
      {
        askedByLabel: 'Perito',
        question: 'O imóvel apresenta melhorias que alterem seu valor?',
        answer: 'A cozinha foi reformada em 2026.',
      },
    ],
    diligences: [
      {
        typeLabel: 'Inspeção',
        description: 'Inspeção do imóvel CAS-9007.',
        scheduledAt: '2026-12-02T09:00:00-04:00',
        doneAt: '2026-12-02T11:30:00-04:00',
        statusLabel: 'Realizada',
      },
    ],
    sections: {
      introduccion: 'Introdução redigida pelo perito.',
      metodologia: 'Metodologia descrita pelo perito.',
      conclusion: 'Conclusão redigida pelo perito.',
      aclaraciones: '',
    },
    draft: true,
    ...overrides,
  };
}

describe('perícias: composição do laudo (texto)', () => {
  it('compõe o laudo apenas com os dados do processo e as seções do perito', () => {
    const text = composeLaudoText(makeInput());
    expect(text).toContain('0001234-56.2026.8.12.0001');
    expect(text).toContain('Avaliação do valor de mercado do imóvel CAS-9007.');
    expect(text).toContain('Maria Proprietária de Teste');
    expect(text).toContain('Introdução redigida pelo perito.');
    expect(text).toContain('Conclusão redigida pelo perito.');
    // Intl.NumberFormat('pt-BR') usa espaço duro (U+00A0) após "R$".
    expect(text.replace(/\u00a0/g, ' ')).toContain('R$ 3.500,00');
    expect(text).toContain('Sem resposta registrada.');
    expect(text).toContain('A cozinha foi reformada em 2026.');
  });

  it('uma conclusão vazia se marca como pendente: nunca se inventa', () => {
    const text = composeLaudoText(
      makeInput({
        sections: {
          introduccion: 'Introdução redigida pelo perito.',
          metodologia: '',
          conclusion: '',
          aclaraciones: '',
        },
      }),
    );
    expect(text).toContain('Pendente de redação pelo perito.');
    expect(text).toContain(
      'Este laudo não contém conclusões técnicas até que o perito as redija e aprove.',
    );
    expect(text).not.toContain('se concluye que');
    expect(text).not.toContain('valor concluido');
  });

  it('sem quesitos nem diligências o diz explicitamente', () => {
    const text = composeLaudoText(makeInput({ questions: [], diligences: [] }));
    expect(text).toContain('Não há quesitos registrados no processo.');
    expect(text).toContain('Não há diligências registradas no processo.');
  });

  it('sem honorários informados o diz explicitamente', () => {
    const text = composeLaudoText(makeInput({ feesValue: null, feesStatusLabel: null }));
    expect(text).toContain('Honorários: não informados.');
  });
});

describe('perícias: PDF do laudo em rascunho', () => {
  it('gera um PDF não vazio com cabeçalho %PDF', async () => {
    const bytes = await generateLaudoPdf(makeInput());
    expect(bytes.length).toBeGreaterThan(500);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it('gera um PDF embora todas as seções estejam vazias', async () => {
    const bytes = await generateLaudoPdf(
      makeInput({
        sections: { introduccion: '', metodologia: '', conclusion: '', aclaraciones: '' },
        questions: [],
        diligences: [],
        feesValue: null,
        feesStatusLabel: null,
      }),
    );
    expect(bytes.length).toBeGreaterThan(0);
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it('pagina um laudo longo em várias páginas', async () => {
    const longSection = 'Texto longo de teste para comprovar a paginação do laudo. '.repeat(40);
    const bytes = await generateLaudoPdf(
      makeInput({
        sections: {
          introduccion: longSection,
          metodologia: longSection,
          conclusion: longSection,
          aclaraciones: longSection,
        },
      }),
    );
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThan(1);
  });

  it('o PDF em rascunho e o aprovado diferem no título', async () => {
    const draftBytes = await generateLaudoPdf(makeInput({ draft: true }));
    const finalBytes = await generateLaudoPdf(makeInput({ draft: false }));
    // Os bytes diferem porque o título e o aviso mudam.
    expect(Buffer.from(draftBytes).equals(Buffer.from(finalBytes))).toBe(false);
    expect(draftBytes.length).toBeGreaterThan(0);
    expect(finalBytes.length).toBeGreaterThan(0);
  });
});
