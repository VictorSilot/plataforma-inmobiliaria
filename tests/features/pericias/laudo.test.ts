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
    plaintiffName: 'María Propietaria de Prueba',
    defendantName: 'João Inquilino de Prueba',
    plaintiffLawyerName: 'Ana Abogada de Prueba',
    defendantLawyerName: 'Bruno Abogado de Prueba',
    expertName: 'Carlos Corretor (CRECI 012345-MS)',
    feesValue: 3500,
    feesStatusLabel: 'Pendiente',
    questions: [
      {
        askedByLabel: 'Demandante',
        question: '¿Cuál es el valor de mercado actual del inmueble?',
        answer: null,
      },
      {
        askedByLabel: 'Perito',
        question: '¿El inmueble presenta mejoras que alteren su valor?',
        answer: 'La cocina fue reformada en 2026.',
      },
    ],
    diligences: [
      {
        typeLabel: 'Inspección',
        description: 'Inspección del inmueble CAS-9007.',
        scheduledAt: '2026-12-02T09:00:00-04:00',
        doneAt: '2026-12-02T11:30:00-04:00',
        statusLabel: 'Realizada',
      },
    ],
    sections: {
      introduccion: 'Introducción redactada por el perito.',
      metodologia: 'Metodología descrita por el perito.',
      conclusion: 'Conclusión redactada por el perito.',
      aclaraciones: '',
    },
    draft: true,
    ...overrides,
  };
}

describe('pericias: composición del laudo (texto)', () => {
  it('compone el laudo solo con los datos del expediente y las secciones del perito', () => {
    const text = composeLaudoText(makeInput());
    expect(text).toContain('0001234-56.2026.8.12.0001');
    expect(text).toContain('Avaliação do valor de mercado do imóvel CAS-9007.');
    expect(text).toContain('María Propietaria de Prueba');
    expect(text).toContain('Introducción redactada por el perito.');
    expect(text).toContain('Conclusión redactada por el perito.');
    // Intl.NumberFormat('pt-BR') usa espacio duro (U+00A0) tras "R$".
    expect(text.replace(/\u00a0/g, ' ')).toContain('R$ 3.500,00');
    expect(text).toContain('Sin respuesta registrada.');
    expect(text).toContain('La cocina fue reformada en 2026.');
  });

  it('una conclusión vacía se marca como pendiente: nunca se inventa', () => {
    const text = composeLaudoText(
      makeInput({
        sections: {
          introduccion: 'Introducción redactada por el perito.',
          metodologia: '',
          conclusion: '',
          aclaraciones: '',
        },
      }),
    );
    expect(text).toContain('Pendiente de redacción por el perito.');
    expect(text).toContain(
      'Este laudo no contiene conclusiones técnicas hasta que el perito las redacte y apruebe.',
    );
    expect(text).not.toContain('se concluye que');
    expect(text).not.toContain('valor concluido');
  });

  it('sin quesitos ni diligencias lo dice explícitamente', () => {
    const text = composeLaudoText(makeInput({ questions: [], diligences: [] }));
    expect(text).toContain('No hay quesitos registrados en el expediente.');
    expect(text).toContain('No hay diligencias registradas en el expediente.');
  });

  it('sin honorarios informados lo dice explícitamente', () => {
    const text = composeLaudoText(makeInput({ feesValue: null, feesStatusLabel: null }));
    expect(text).toContain('Honorarios: no informados.');
  });
});

describe('pericias: PDF del laudo en borrador', () => {
  it('genera un PDF no vacío con cabecera %PDF', async () => {
    const bytes = await generateLaudoPdf(makeInput());
    expect(bytes.length).toBeGreaterThan(500);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it('genera un PDF aunque todas las secciones estén vacías', async () => {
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

  it('pagina un laudo largo en varias páginas', async () => {
    const longSection = 'Texto largo de prueba para comprobar la paginación del laudo. '.repeat(40);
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

  it('el PDF en borrador y el aprobado difieren en el título', async () => {
    const draftBytes = await generateLaudoPdf(makeInput({ draft: true }));
    const finalBytes = await generateLaudoPdf(makeInput({ draft: false }));
    // Los bytes difieren porque el título y el aviso cambian.
    expect(Buffer.from(draftBytes).equals(Buffer.from(finalBytes))).toBe(false);
    expect(draftBytes.length).toBeGreaterThan(0);
    expect(finalBytes.length).toBeGreaterThan(0);
  });
});
