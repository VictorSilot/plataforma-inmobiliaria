/**
 * Lógica pura do módulo de operações: comissões, participações,
 * agregações mensais, consolidação/validação DIMOB, rodízio e prazos.
 *
 * Sem defaults financeiros inventados: percentuais e valores são sempre
 * informados pelo usuário. Quando falta um dado, o resultado é null
 * (nunca um percentual presumido).
 */
import type {
  CommissionParticipant,
  DimobRecordType,
  OperationType,
} from '../types';

/** Arredonda para 2 casas (centavos), evitando ruído de ponto flutuante. */
export function round2(value: number): number {
  const epsilon = Math.sign(value) * 1e-9;
  return Math.round((value + epsilon) * 100) / 100;
}

// ---------------------------------------------------------------------------
// Comissão de uma operação
// ---------------------------------------------------------------------------

export interface CommissionInput {
  operationType: OperationType;
  propertyValue?: number | null;
  commissionPercent?: number | null;
  /** Locação: aluguel mensal e percentual de administração informados. */
  monthlyRent?: number | null;
  adminPercent?: number | null;
  expenses?: number | null;
  amountReceived?: number | null;
}

export interface CommissionResult {
  /** Base sobre a qual o percentual incide (valor do imóvel ou aluguel). */
  base: number | null;
  /** Percentual aplicado (o que o usuário informou). */
  percent: number | null;
  commissionTotal: number | null;
  /** Total menos despesas. */
  commissionNet: number | null;
  /** Saldo a receber: líquida menos o já recebido. */
  balance: number | null;
  expenses: number;
  amountReceived: number;
}

/**
 * Calcula comissão total, líquida e saldo.
 * - Venda/regularização: base = valor do imóvel, % = commission_percent.
 * - Locação: se houver aluguel mensal + % de administração, a comissão
 *   mensal é aluguel × admin%; senão usa valor × commission_percent.
 * Sem base ou sem percentual informado, total/líquida/saldo são null.
 */
export function computeCommission(input: CommissionInput): CommissionResult {
  const expenses = input.expenses ?? 0;
  const amountReceived = input.amountReceived ?? 0;

  let base: number | null = input.propertyValue ?? null;
  let percent: number | null = input.commissionPercent ?? null;
  if (
    input.operationType === 'locacao' &&
    input.monthlyRent != null &&
    input.adminPercent != null
  ) {
    base = input.monthlyRent;
    percent = input.adminPercent;
  }

  if (base == null || percent == null) {
    return {
      base,
      percent,
      commissionTotal: null,
      commissionNet: null,
      balance: null,
      expenses,
      amountReceived,
    };
  }

  const commissionTotal = round2((base * percent) / 100);
  const commissionNet = round2(commissionTotal - expenses);
  const balance = round2(commissionNet - amountReceived);
  return { base, percent, commissionTotal, commissionNet, balance, expenses, amountReceived };
}

// ---------------------------------------------------------------------------
// Participações na comissão (participants jsonb)
// ---------------------------------------------------------------------------

export interface ParticipantInput {
  name: string;
  percent: number;
}

export interface ParticipantsResult {
  participants: CommissionParticipant[];
  totalPercent: number;
  remainingPercent: number;
  /** Soma dos percentuais ≤ 100 e todos os nomes preenchidos. */
  valid: boolean;
  errors: string[];
}

/**
 * Distribui a comissão líquida entre os participantes pelos percentuais
 * informados. Não presume divisão nenhuma: quem não está na lista não
 * recebe, e o percentual restante fica explícito.
 */
export function computeParticipants(
  inputs: ParticipantInput[],
  commissionNet: number | null,
): ParticipantsResult {
  const errors: string[] = [];
  const participants = inputs.map((input) => {
    if (!input.name.trim()) errors.push('Participante sem nome.');
    if (input.percent < 0) errors.push(`Percentual negativo para "${input.name}".`);
    return {
      name: input.name.trim(),
      percent: input.percent,
      amount:
        commissionNet == null ? 0 : round2((commissionNet * input.percent) / 100),
    };
  });
  const totalPercent = round2(inputs.reduce((sum, p) => sum + p.percent, 0));
  if (totalPercent > 100) {
    errors.push(`A soma das participações (${totalPercent}%) passa de 100%.`);
  }
  return {
    participants,
    totalPercent,
    remainingPercent: round2(100 - totalPercent),
    valid: errors.length === 0,
    errors,
  };
}

// ---------------------------------------------------------------------------
// Agregação mensal (gráficos de vendas e comissões)
// ---------------------------------------------------------------------------

export interface MonthlyAggregate {
  month: number; // 1-12
  operations: number;
  salesValue: number;
  commissionGenerated: number;
  commissionReceived: number;
}

export interface AggregatableOperation {
  operation_type: OperationType;
  property_value: number | null;
  commission_total: number | null;
  amount_received: number;
  commission_status: string;
  closed_at: string | null;
}

/**
 * Agrupa as operações fechadas no ano, mês a mês. Operações canceladas
 * não geram comissão nem valor de venda. Sem closed_at, a operação não
 * entra no gráfico (não há mês para atribuir).
 */
export function aggregateMonthly(
  operations: AggregatableOperation[],
  year: number,
): MonthlyAggregate[] {
  const months: MonthlyAggregate[] = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    operations: 0,
    salesValue: 0,
    commissionGenerated: 0,
    commissionReceived: 0,
  }));

  for (const op of operations) {
    if (!op.closed_at || op.commission_status === 'cancelada') continue;
    const [y, m] = op.closed_at.split('-').map(Number);
    if (y !== year || !m || m < 1 || m > 12) continue;
    const bucket = months[m - 1];
    bucket.operations += 1;
    if (op.operation_type === 'venda') bucket.salesValue += op.property_value ?? 0;
    bucket.commissionGenerated += op.commission_total ?? 0;
    bucket.commissionReceived += op.amount_received ?? 0;
  }

  for (const bucket of months) {
    bucket.salesValue = round2(bucket.salesValue);
    bucket.commissionGenerated = round2(bucket.commissionGenerated);
    bucket.commissionReceived = round2(bucket.commissionReceived);
  }
  return months;
}

// ---------------------------------------------------------------------------
// CPF / CNPJ (validação de dígitos verificadores)
// ---------------------------------------------------------------------------

export function onlyDigits(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '');
}

export function isValidCpf(value: string | null | undefined): boolean {
  const cpf = onlyDigits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const check = (length: number): boolean => {
    let sum = 0;
    for (let i = 0; i < length; i += 1) sum += Number(cpf[i]) * (length + 1 - i);
    const digit = (sum * 10) % 11;
    return (digit === 10 ? 0 : digit) === Number(cpf[length]);
  };
  return check(9) && check(10);
}

export function isValidCnpj(value: string | null | undefined): boolean {
  const cnpj = onlyDigits(value);
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;
  const check = (length: number): boolean => {
    let sum = 0;
    let weight = length - 7;
    for (let i = 0; i < length; i += 1) {
      sum += Number(cnpj[i]) * weight;
      weight = weight === 2 ? 9 : weight - 1;
    }
    const digit = sum % 11;
    return (digit < 2 ? 0 : 11 - digit) === Number(cnpj[length]);
  };
  return check(12) && check(13);
}

/** Documento válido para DIMOB: CPF (11) ou CNPJ (14) com dígitos certos. */
export function hasValidDocument(contact: {
  cpf: string | null;
  cnpj: string | null;
} | null | undefined): boolean {
  if (!contact) return false;
  return isValidCpf(contact.cpf) || isValidCnpj(contact.cnpj);
}

// ---------------------------------------------------------------------------
// DIMOB: consolidação a partir de locações e intermediações do ano
// ---------------------------------------------------------------------------

export interface DimobRentalContract {
  id: string;
  owner_id: string;
  tenant_id: string;
  property_id: string;
  start_date: string; // YYYY-MM-DD
  end_date: string;
  monthly_value: number;
  admin_commission_percent: number | null;
  status: string;
}

export interface DimobSalesOperation {
  id: string;
  operation_type: OperationType;
  property_id: string | null;
  buyer_id: string | null;
  seller_id: string | null;
  commission_total: number | null;
  commission_status: string;
  closed_at: string | null;
}

export interface DimobDraft {
  year: number;
  month: number;
  record_type: DimobRecordType;
  owner_id: string | null;
  tenant_id: string | null;
  property_id: string | null;
  rental_contract_id: string | null;
  rent_value: number | null;
  commission_value: number | null;
}

/** Meses (1-12) de `year` em que o contrato esteve vigente. */
export function contractMonthsInYear(
  startDate: string,
  endDate: string,
  year: number,
): number[] {
  const [sy, sm] = startDate.split('-').map(Number);
  const [ey, em] = endDate.split('-').map(Number);
  if (!sy || !sm || !ey || !em) return [];
  const months: number[] = [];
  for (let month = 1; month <= 12; month += 1) {
    const afterStart = year > sy || (year === sy && month >= sm);
    const beforeEnd = year < ey || (year === ey && month <= em);
    if (afterStart && beforeEnd) months.push(month);
  }
  return months;
}

/**
 * Consolida os registros DIMOB do ano:
 * - Locação: um registro por mês vigente de cada contrato de locação
 *   (exceto rascunhos/cancelados), com aluguel e comissão de
 *   administração (só se o percentual estiver no contrato).
 * - Intermediação: uma por operação de venda fechada no ano
 *   (exceto canceladas), no mês do fechamento; vendedor vai como
 *   owner_id (alienante) e comprador como tenant_id (adquirente).
 * Isto é consolidação interna para conferência — NÃO é transmissão.
 */
export function consolidateDimob(
  year: number,
  rentalContracts: DimobRentalContract[],
  salesOperations: DimobSalesOperation[],
): DimobDraft[] {
  const drafts: DimobDraft[] = [];

  for (const contract of rentalContracts) {
    if (contract.status === 'draft' || contract.status === 'cancelled') continue;
    for (const month of contractMonthsInYear(contract.start_date, contract.end_date, year)) {
      drafts.push({
        year,
        month,
        record_type: 'locacao',
        owner_id: contract.owner_id,
        tenant_id: contract.tenant_id,
        property_id: contract.property_id,
        rental_contract_id: contract.id,
        rent_value: round2(contract.monthly_value),
        commission_value:
          contract.admin_commission_percent == null
            ? null
            : round2((contract.monthly_value * contract.admin_commission_percent) / 100),
      });
    }
  }

  for (const op of salesOperations) {
    if (op.operation_type !== 'venda') continue;
    if (op.commission_status === 'cancelada' || !op.closed_at) continue;
    const [y, m] = op.closed_at.split('-').map(Number);
    if (y !== year || !m) continue;
    drafts.push({
      year,
      month: m,
      record_type: 'intermediacao',
      owner_id: op.seller_id,
      tenant_id: op.buyer_id,
      property_id: op.property_id,
      rental_contract_id: null,
      rent_value: null,
      commission_value: op.commission_total == null ? null : round2(op.commission_total),
    });
  }

  return drafts.sort(
    (a, b) =>
      a.month - b.month ||
      a.record_type.localeCompare(b.record_type) ||
      (a.owner_id ?? '').localeCompare(b.owner_id ?? ''),
  );
}

export interface DimobContactInfo {
  full_name: string;
  cpf: string | null;
  cnpj: string | null;
}

export interface DimobValidation {
  index: number;
  issues: string[];
}

/**
 * Valida a completude de cada registro consolidado: partes presentes,
 * CPF/CNPJ válido de cada parte e valores informados. Devolve apenas
 * os registros com problema, com as pendências em texto.
 */
export function validateDimobDrafts(
  drafts: DimobDraft[],
  contactsById: Map<string, DimobContactInfo>,
): DimobValidation[] {
  const validations: DimobValidation[] = [];

  drafts.forEach((draft, index) => {
    const issues: string[] = [];
    const ownerLabel = draft.record_type === 'locacao' ? 'Locador' : 'Vendedor (alienante)';
    const tenantLabel = draft.record_type === 'locacao' ? 'Locatário' : 'Comprador (adquirente)';

    if (!draft.owner_id) issues.push(`${ownerLabel} não informado.`);
    else if (!hasValidDocument(contactsById.get(draft.owner_id))) {
      issues.push(`${ownerLabel} sem CPF/CNPJ válido no cadastro.`);
    }
    if (!draft.tenant_id) issues.push(`${tenantLabel} não informado.`);
    else if (!hasValidDocument(contactsById.get(draft.tenant_id))) {
      issues.push(`${tenantLabel} sem CPF/CNPJ válido no cadastro.`);
    }
    if (!draft.property_id) issues.push('Imóvel não vinculado.');
    if (draft.record_type === 'locacao' && draft.rent_value == null) {
      issues.push('Valor do aluguel não informado.');
    }
    if (draft.commission_value == null) {
      issues.push('Valor da comissão não informado (percentual não cadastrado).');
    }

    if (issues.length > 0) validations.push({ index, issues });
  });

  return validations;
}

/**
 * Gera o arquivo de texto de TESTE da consolidação DIMOB.
 *
 * ATENÇÃO: este NÃO é o layout oficial da Receita Federal e NÃO serve
 * para transmissão. É um arquivo de conferência interna, delimitado por
 * "|", com o layout documentado no cabeçalho. A declaração oficial é
 * feita no programa DIMOB da Receita (ver docs/INTEGRACIONES.md).
 */
export function buildDimobTestFile(
  year: number,
  drafts: DimobDraft[],
  contactsById: Map<string, DimobContactInfo>,
  generatedAt: Date = new Date(),
): string {
  const docOf = (id: string | null): string => {
    if (!id) return '';
    const contact = contactsById.get(id);
    if (!contact) return '';
    return onlyDigits(contact.cpf) || onlyDigits(contact.cnpj);
  };
  const nameOf = (id: string | null): string =>
    id ? (contactsById.get(id)?.full_name ?? '') : '';
  const money = (value: number | null): string =>
    value == null ? '' : value.toFixed(2);

  const lines: string[] = [
    'ARQUIVO DE TESTE DIMOB - CONFERENCIA INTERNA',
    'ESTE ARQUIVO NAO E O LAYOUT OFICIAL DA RECEITA FEDERAL E NAO SERVE PARA TRANSMISSAO.',
    `Ano-calendario: ${year}`,
    `Gerado em: ${generatedAt.toISOString()}`,
    `Total de registros: ${drafts.length}`,
    '',
    'Layout (delimitado por |):',
    'tipo(locacao|intermediacao)|ano|mes|doc_parte1|nome_parte1|doc_parte2|nome_parte2|valor_aluguel|valor_comissao',
    'Parte 1 = locador ou vendedor (alienante). Parte 2 = locatario ou comprador (adquirente).',
    'Valores em reais com ponto decimal. Campo vazio = dado nao informado.',
    '',
  ];

  for (const draft of drafts) {
    lines.push(
      [
        draft.record_type,
        String(draft.year),
        String(draft.month).padStart(2, '0'),
        docOf(draft.owner_id),
        nameOf(draft.owner_id),
        docOf(draft.tenant_id),
        nameOf(draft.tenant_id),
        money(draft.rent_value),
        money(draft.commission_value),
      ].join('|'),
    );
  }

  const totalRent = round2(drafts.reduce((sum, d) => sum + (d.rent_value ?? 0), 0));
  const totalCommission = round2(
    drafts.reduce((sum, d) => sum + (d.commission_value ?? 0), 0),
  );
  lines.push('', `TOTAL_ALUGUEIS|${totalRent.toFixed(2)}`);
  lines.push(`TOTAL_COMISSOES|${totalCommission.toFixed(2)}`);
  return lines.join('\n') + '\n';
}

// ---------------------------------------------------------------------------
// Rodízio de corretores
// ---------------------------------------------------------------------------

/**
 * Próximo corretor do rodízio a partir do índice salvo. Devolve o
 * corretor e o próximo índice (circular). Lista vazia => null.
 */
export function pickNextBroker(
  brokerIds: string[],
  nextIndex: number,
): { brokerId: string; nextIndex: number } | null {
  if (brokerIds.length === 0) return null;
  const index = ((nextIndex % brokerIds.length) + brokerIds.length) % brokerIds.length;
  return { brokerId: brokerIds[index], nextIndex: index + 1 };
}

// ---------------------------------------------------------------------------
// Prazos (regularização)
// ---------------------------------------------------------------------------

export type DeadlineAlert = 'vencido' | 'critico' | 'atencao' | 'ok' | 'sem_prazo';

/** Dias de hoje até a data (YYYY-MM-DD); negativo = já venceu. */
export function daysUntil(date: string | null, today: Date = new Date()): number | null {
  if (!date) return null;
  const [y, m, d] = date.split('-').map(Number);
  if (!y || !m || !d) return null;
  const target = new Date(y, m - 1, d);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((target.getTime() - start.getTime()) / 86_400_000);
}

export function deadlineAlert(
  date: string | null,
  today: Date = new Date(),
): { level: DeadlineAlert; days: number | null } {
  const days = daysUntil(date, today);
  if (days == null) return { level: 'sem_prazo', days };
  if (days < 0) return { level: 'vencido', days };
  if (days <= 7) return { level: 'critico', days };
  if (days <= 30) return { level: 'atencao', days };
  return { level: 'ok', days };
}
