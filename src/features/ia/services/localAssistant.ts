/**
 * Asistente LOCAL (Etapa 14) — motor determinista, sin modelo de lenguaje.
 *
 * REGLAS DE HONESTIDAD (no negociables):
 *  - Responde SOLO desde el CompanyDataSnapshot que se le pasa, que a su
 *    vez solo contiene datos reales de la empresa leídos de Supabase
 *    bajo RLS (ver services/companyData.ts).
 *  - NUNCA inventa clientes, valores, documentos ni fechas. Si el dato
 *    no está en el snapshot, la respuesta lo dice explícitamente.
 *  - NUNCA decide asuntos financieros, contractuales o judiciales:
 *    solo resume y sugiere acciones para que una persona las apruebe.
 *  - Cada respuesta indica sus fuentes (tablas y filtros) para que el
 *    usuario pueda verificarla.
 *
 * El catálogo de intenciones es cerrado: cualquier pregunta fuera de él
 * recibe la respuesta "No tengo ese dato en el sistema".
 */
import {
  ASSISTANT_UNKNOWN_ANSWER,
  type AssistantAnswer,
  type AssistantIntent,
  type CompanyDataSnapshot,
} from '../types';
import { formatBRL, formatDate, formatDateTime } from '@/lib/utils';

/** Normaliza una pregunta para la detección de intención (minúsculas, sin acentos). */
export function normalizeQuestion(question: string): string {
  return question
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function hasAny(normalized: string, words: string[]): boolean {
  return words.some((word) => normalized.includes(word));
}

/** Detecta la intención de la pregunta dentro del catálogo cerrado. */
export function detectIntent(question: string): AssistantIntent {
  const q = normalizeQuestion(question);

  if (
    hasAny(q, ['resumen', 'cartera', 'como va', 'como esta', 'estado general', 'panel', 'situacion'])
  ) {
    return 'summary';
  }
  // Contratos por vencer ANTES que alquileres: "¿qué contratos vencen?"
  // contiene "vencen" y si no se comprueba primero caería en rent_due.
  if (
    hasAny(q, ['contrato', 'contratos']) &&
    hasAny(q, ['vencer', 'vencen', 'vence', 'expirar', 'expiran', 'renovar', 'renovacion', 'termina', 'terminan', 'pronto'])
  ) {
    return 'contracts_expiring';
  }
  if (
    hasAny(q, [
      'vencimiento',
      'vencer',
      'vencen',
      'vencido',
      'vencidos',
      'alquiler',
      'alquileres',
      'cobro',
      'cobrar',
      'moroso',
      'morosos',
      'atrasado',
      'atrasados',
      'pago',
      'pagos',
      'debe',
      'deben',
    ])
  ) {
    return 'rent_due';
  }
  if (hasAny(q, ['visita', 'visitas', 'agenda'])) {
    return 'visits';
  }
  // Solo el plural o la palabra "cliente/contacto": el singular
  // "inquilino" o "propietario" aparece en preguntas de decisión
  // ("¿debo demandar al inquilino?") que están fuera del catálogo.
  if (hasAny(q, ['cliente', 'clientes', 'contacto', 'contactos', 'inquilinos'])) {
    return 'clients';
  }
  if (hasAny(q, ['inmueble', 'inmuebles', 'disponible', 'disponibles', 'venta', 'alquileres disponibles'])) {
    return 'properties';
  }
  return 'unknown';
}

function chargeLine(charge: CompanyDataSnapshot['overdueCharges'][number]): string {
  const pending = charge.expectedValue - charge.paidValue;
  return (
    `• ${charge.tenantName} — ${charge.propertyLabel} — referencia ${charge.referenceMonth}: ` +
    `vencimiento ${formatDate(charge.dueDate)}, esperado ${formatBRL(charge.expectedValue)}, ` +
    `pagado ${formatBRL(charge.paidValue)}, pendiente ${formatBRL(pending)}.`
  );
}

/**
 * Responde una pregunta usando SOLO los datos del snapshot.
 * Función pura (sin Supabase, sin red): se puede probar con datos
 * de prueba y su comportamiento es idéntico en producción.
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
      suggestion: 'Si el dato debería estar en la plataforma, regístralo primero en su módulo (Clientes, Alquileres, Visitas…) y vuelve a preguntar.',
      sources: ['Catálogo de preguntas del asistente local (sin datos consultados)'],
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
        `Resumen de tu empresa (datos del ${formatDateTime(answeredAt)}):\n` +
        `• Clientes registrados: ${snapshot.contactsTotal}.\n` +
        `• Alquileres activos: ${snapshot.activeRentalsCount}.\n` +
        `• Inmuebles disponibles: ${snapshot.availablePropertiesCount}.\n` +
        `• Cargos de alquiler vencidos o con saldo pendiente: ${snapshot.overdueCharges.length}, por un total pendiente de ${formatBRL(overdueTotal)}.\n` +
        `• Cargos por vencer en los próximos 7 días: ${snapshot.upcomingCharges.length}.\n` +
        `• Contratos de alquiler que vencen en los próximos 30 días: ${snapshot.expiringContracts.length}.\n` +
        `• Visitas programadas en los próximos 7 días: ${snapshot.upcomingVisits.length}.`,
      suggestion:
        snapshot.overdueCharges.length > 0
          ? 'Hay alquileres vencidos: revisa cada cargo en el módulo de Alquileres antes de contactar al inquilino. La decisión de cobrar multa o iniciar un cobro la toma una persona.'
          : null,
      sources: [
        'contacts (conteo y recientes)',
        'rental_contracts (activos y por vencer)',
        'rent_charges (vencidos y próximos 7 días)',
        'properties (disponibles)',
        'visits (próximos 7 días)',
      ],
    };
  }

  if (intent === 'rent_due') {
    if (snapshot.overdueCharges.length === 0 && snapshot.upcomingCharges.length === 0) {
      return {
        ...base,
        intent,
        text: 'No hay alquileres vencidos ni por vencer en los próximos 7 días según los cargos registrados en el sistema.',
        suggestion: null,
        sources: ['rent_charges (vencidos y próximos 7 días)'],
      };
    }
    const lines: string[] = [];
    if (snapshot.overdueCharges.length > 0) {
      lines.push(`Vencidos o con saldo pendiente (${snapshot.overdueCharges.length}):`);
      lines.push(...snapshot.overdueCharges.map(chargeLine));
    }
    if (snapshot.upcomingCharges.length > 0) {
      lines.push(`Por vencer en los próximos 7 días (${snapshot.upcomingCharges.length}):`);
      lines.push(...snapshot.upcomingCharges.map(chargeLine));
    }
    return {
      ...base,
      intent,
      text: lines.join('\n'),
      suggestion:
        'Revisa cada cargo en el módulo de Alquileres y, si corresponde, envía el recordatorio por WhatsApp desde el módulo de WhatsApp (solo con consentimiento del contacto). La decisión de cobrar multa o iniciar un cobro la toma una persona, no el asistente.',
      sources: ['rent_charges (vencidos y próximos 7 días)', 'rental_contracts', 'contacts (inquilino)'],
    };
  }

  if (intent === 'contracts_expiring') {
    if (snapshot.expiringContracts.length === 0) {
      return {
        ...base,
        intent,
        text: 'No hay contratos de alquiler activos que venzan en los próximos 30 días según los datos registrados.',
        suggestion: null,
        sources: ['rental_contracts (activos, fin de vigencia en próximos 30 días)'],
      };
    }
    return {
      ...base,
      intent,
      text:
        `Contratos de alquiler que vencen en los próximos 30 días (${snapshot.expiringContracts.length}):\n` +
        snapshot.expiringContracts
          .map(
            (contract) =>
              `• ${contract.tenantName} — ${contract.propertyLabel}: vence el ${formatDate(contract.endDate)}, alquiler mensual ${formatBRL(contract.monthlyValue)}.`,
          )
          .join('\n'),
      suggestion:
        'Contacta al propietario y al inquilino para acordar la renovación; la renovación y sus condiciones las deciden las partes, no el asistente.',
      sources: ['rental_contracts (activos, fin de vigencia en próximos 30 días)', 'contacts (inquilino)'],
    };
  }

  if (intent === 'visits') {
    if (snapshot.upcomingVisits.length === 0) {
      return {
        ...base,
        intent,
        text: 'No hay visitas programadas en los próximos 7 días según la agenda registrada.',
        suggestion: null,
        sources: ['visits (programadas, próximos 7 días)'],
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
              `• ${formatDateTime(visit.scheduledAt)} — ${visit.propertyLabel} con ${visit.clientName} (${visit.status}).`,
          )
          .join('\n'),
      suggestion: 'Confirma cada visita por WhatsApp desde el módulo de WhatsApp (plantilla de confirmación, solo con consentimiento).',
      sources: ['visits (programadas, próximos 7 días)', 'properties', 'contacts (cliente)'],
    };
  }

  if (intent === 'clients') {
    const recent =
      snapshot.recentContacts.length > 0
        ? `\nClientes más recientes:\n${snapshot.recentContacts
            .map((contact) => `• ${contact.fullName} (${contact.status}, desde ${formatDate(contact.createdAt)}).`)
            .join('\n')}`
        : '\nNo hay clientes recientes registrados.';
    return {
      ...base,
      intent,
      text: `Hay ${snapshot.contactsTotal} clientes registrados en la empresa.${recent}`,
      suggestion: null,
      sources: ['contacts (conteo y 5 más recientes)'],
    };
  }

  // intent === 'properties'
  return {
    ...base,
    intent,
    text: `Hay ${snapshot.availablePropertiesCount} inmuebles con estado "disponible" registrados en la empresa.`,
    suggestion: null,
    sources: ['properties (estado = available)'],
  };
}
