/**
 * Assistente LOCAL (Etapa 14) — motor determinístico, sem modelo de linguagem.
 *
 * REGRAS DE HONESTIDADE (inegociáveis):
 *  - Responde SOMENTE a partir do CompanyDataSnapshot que lhe é passado, que por sua
 *    vez só contém dados reais da empresa lidos do Supabase
 *    sob RLS (ver services/companyData.ts).
 *  - NUNCA inventa clientes, valores, documentos nem datas. Se o dado
 *    não estiver no snapshot, a resposta diz isso explicitamente.
 *  - NUNCA decide assuntos financeiros, contratuais ou judiciais:
 *    apenas resume e sugere ações para uma pessoa aprovar.
 *  - Cada resposta indica suas fontes (tabelas e filtros) para o
 *    usuário poder verificá-la.
 *
 * O catálogo de intenções é fechado: qualquer pergunta fora dele
 * recebe a resposta "Não tenho esse dado no sistema".
 */
import {
  ASSISTANT_UNKNOWN_ANSWER,
  type AssistantAnswer,
  type AssistantIntent,
  type CompanyDataSnapshot,
} from '../types';
import { formatBRL, formatDate, formatDateTime } from '@/lib/utils';

/** Normaliza uma pergunta para a detecção de intenção (minúsculas, sem acentos). */
export function normalizeQuestion(question: string): string {
  return question
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function hasAny(normalized: string, words: string[]): boolean {
  return words.some((word) => normalized.includes(word));
}

/** Detecta a intenção da pergunta dentro do catálogo fechado. */
export function detectIntent(question: string): AssistantIntent {
  const q = normalizeQuestion(question);

  if (
    hasAny(q, ['resumo', 'carteira', 'como vai', 'como esta', 'estado geral', 'painel', 'situacao'])
  ) {
    return 'summary';
  }
  // Contratos a vencer ANTES dos aluguéis: "quais contratos vencem?"
  // contém "vencem" e, se não for verificado primeiro, cairia em rent_due.
  if (
    hasAny(q, ['contrato', 'contratos']) &&
    hasAny(q, ['vencer', 'vencem', 'vence', 'expirar', 'expiram', 'renovar', 'renovacao', 'termina', 'terminam', 'breve'])
  ) {
    return 'contracts_expiring';
  }
  if (
    hasAny(q, [
      'vencimento',
      'vencer',
      'vencem',
      'vencido',
      'vencidos',
      'aluguel',
      'alugueis',
      'cobranca',
      'cobrar',
      'inadimplente',
      'inadimplentes',
      'atrasado',
      'atrasados',
      'pagamento',
      'pagamentos',
      'deve',
      'devem',
    ])
  ) {
    return 'rent_due';
  }
  if (hasAny(q, ['visita', 'visitas', 'agenda'])) {
    return 'visits';
  }
  // Somente o plural ou a palavra "cliente/contato": o singular
  // "inquilino" ou "proprietário" aparece em perguntas de decisão
  // ("devo processar o inquilino?") que estão fora do catálogo.
  if (hasAny(q, ['cliente', 'clientes', 'contato', 'contatos', 'inquilinos'])) {
    return 'clients';
  }
  if (hasAny(q, ['imovel', 'imoveis', 'disponivel', 'disponiveis', 'venda', 'alugueis disponiveis'])) {
    return 'properties';
  }
  return 'unknown';
}

function chargeLine(charge: CompanyDataSnapshot['overdueCharges'][number]): string {
  const pending = charge.expectedValue - charge.paidValue;
  return (
    `• ${charge.tenantName} — ${charge.propertyLabel} — referência ${charge.referenceMonth}: ` +
    `vencimento ${formatDate(charge.dueDate)}, esperado ${formatBRL(charge.expectedValue)}, ` +
    `pago ${formatBRL(charge.paidValue)}, pendente ${formatBRL(pending)}.`
  );
}

/**
 * Responde a uma pergunta usando SOMENTE os dados do snapshot.
 * Função pura (sem Supabase, sem rede): pode ser testada com dados
 * de teste e seu comportamento é idêntico em produção.
 */
export function answerLocally(
  question: string,
  snapshot: CompanyDataSnapshot,
  now: Date = new Date(),
): AssistantAnswer {
  const intent = detectIntent(question);
  const answeredAt = now.toISOString();
  const base = { mode: 'local' as const, answeredAt };

  if (intent === 'unknown') {
    return {
      ...base,
      intent,
      text: ASSISTANT_UNKNOWN_ANSWER,
      suggestion: 'Se o dado deveria estar na plataforma, registre-o primeiro no seu módulo (Clientes, Aluguéis, Visitas…) e pergunte novamente.',
      sources: ['Catálogo de perguntas do assistente local (sem dados consultados)'],
    };
  }

  if (intent === 'summary') {
    const overdueTotal = snapshot.overdueCharges.reduce(
      (sum, charge) => sum + (charge.expectedValue - charge.paidValue),
      0,
    );
    return {
      ...base,
      intent,
      text:
        `Resumo da sua empresa (dados de ${formatDateTime(answeredAt)}):\n` +
        `• Clientes registrados: ${snapshot.contactsTotal}.\n` +
        `• Aluguéis ativos: ${snapshot.activeRentalsCount}.\n` +
        `• Imóveis disponíveis: ${snapshot.availablePropertiesCount}.\n` +
        `• Cobranças de aluguel vencidas ou com saldo pendente: ${snapshot.overdueCharges.length}, com um total pendente de ${formatBRL(overdueTotal)}.\n` +
        `• Cobranças a vencer nos próximos 7 dias: ${snapshot.upcomingCharges.length}.\n` +
        `• Contratos de aluguel que vencem nos próximos 30 dias: ${snapshot.expiringContracts.length}.\n` +
        `• Visitas programadas nos próximos 7 dias: ${snapshot.upcomingVisits.length}.`,
      suggestion:
        snapshot.overdueCharges.length > 0
          ? 'Há aluguéis vencidos: revise cada cobrança no módulo de Aluguéis antes de entrar em contato com o inquilino. A decisão de cobrar multa ou iniciar uma cobrança é de uma pessoa.'
          : null,
      sources: [
        'contacts (contagem e recentes)',
        'rental_contracts (ativos e a vencer)',
        'rent_charges (vencidos e próximos 7 dias)',
        'properties (disponíveis)',
        'visits (próximos 7 dias)',
      ],
    };
  }

  if (intent === 'rent_due') {
    if (snapshot.overdueCharges.length === 0 && snapshot.upcomingCharges.length === 0) {
      return {
        ...base,
        intent,
        text: 'Não há aluguéis vencidos nem a vencer nos próximos 7 dias segundo as cobranças registradas no sistema.',
        suggestion: null,
        sources: ['rent_charges (vencidos e próximos 7 dias)'],
      };
    }
    const lines: string[] = [];
    if (snapshot.overdueCharges.length > 0) {
      lines.push(`Vencidos ou com saldo pendente (${snapshot.overdueCharges.length}):`);
      lines.push(...snapshot.overdueCharges.map(chargeLine));
    }
    if (snapshot.upcomingCharges.length > 0) {
      lines.push(`A vencer nos próximos 7 dias (${snapshot.upcomingCharges.length}):`);
      lines.push(...snapshot.upcomingCharges.map(chargeLine));
    }
    return {
      ...base,
      intent,
      text: lines.join('\n'),
      suggestion:
        'Revise cada cobrança no módulo de Aluguéis e, se for o caso, envie o lembrete por WhatsApp a partir do módulo de WhatsApp (somente com o consentimento do contato). A decisão de cobrar multa ou iniciar uma cobrança é de uma pessoa, não do assistente.',
      sources: ['rent_charges (vencidos e próximos 7 dias)', 'rental_contracts', 'contacts (inquilino)'],
    };
  }

  if (intent === 'contracts_expiring') {
    if (snapshot.expiringContracts.length === 0) {
      return {
        ...base,
        intent,
        text: 'Não há contratos de aluguel ativos que vençam nos próximos 30 dias segundo os dados registrados.',
        suggestion: null,
        sources: ['rental_contracts (ativos, fim da vigência nos próximos 30 dias)'],
      };
    }
    return {
      ...base,
      intent,
      text:
        `Contratos de aluguel que vencem nos próximos 30 dias (${snapshot.expiringContracts.length}):\n` +
        snapshot.expiringContracts
          .map(
            (contract) =>
              `• ${contract.tenantName} — ${contract.propertyLabel}: vence em ${formatDate(contract.endDate)}, aluguel mensal ${formatBRL(contract.monthlyValue)}.`,
          )
          .join('\n'),
      suggestion:
        'Entre em contato com o proprietário e o inquilino para acertar a renovação; a renovação e suas condições são decididas pelas partes, não pelo assistente.',
      sources: ['rental_contracts (ativos, fim da vigência nos próximos 30 dias)', 'contacts (inquilino)'],
    };
  }

  if (intent === 'visits') {
    if (snapshot.upcomingVisits.length === 0) {
      return {
        ...base,
        intent,
        text: 'Não há visitas programadas nos próximos 7 dias segundo a agenda registrada.',
        suggestion: null,
        sources: ['visits (programadas, próximos 7 dias)'],
      };
    }
    return {
      ...base,
      intent,
      text:
        `Próximas visitas (${snapshot.upcomingVisits.length}):\n` +
        snapshot.upcomingVisits
          .map(
            (visit) =>
              `• ${formatDateTime(visit.scheduledAt)} — ${visit.propertyLabel} com ${visit.clientName} (${visit.status}).`,
          )
          .join('\n'),
      suggestion: 'Confirme cada visita por WhatsApp a partir do módulo de WhatsApp (modelo de confirmação, somente com consentimento).',
      sources: ['visits (programadas, próximos 7 dias)', 'properties', 'contacts (cliente)'],
    };
  }

  if (intent === 'clients') {
    const recent =
      snapshot.recentContacts.length > 0
        ? `\nClientes mais recentes:\n${snapshot.recentContacts
            .map((contact) => `• ${contact.fullName} (${contact.status}, desde ${formatDate(contact.createdAt)}).`)
            .join('\n')}`
        : '\nNão há clientes recentes registrados.';
    return {
      ...base,
      intent,
      text: `Há ${snapshot.contactsTotal} clientes registrados na empresa.${recent}`,
      suggestion: null,
      sources: ['contacts (contagem e 5 mais recentes)'],
    };
  }

  // intent === 'properties'
  return {
    ...base,
    intent,
    text: `Há ${snapshot.availablePropertiesCount} imóveis com estado "disponível" registrados na empresa.`,
    suggestion: null,
    sources: ['properties (estado = available)'],
  };
}
