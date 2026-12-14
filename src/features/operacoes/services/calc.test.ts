import { describe, expect, it } from 'vitest';
import {
  aggregateMonthly,
  buildDimobTestFile,
  computeCommission,
  computeParticipants,
  consolidateDimob,
  contractMonthsInYear,
  deadlineAlert,
  hasValidDocument,
  isValidCnpj,
  isValidCpf,
  pickNextBroker,
  validateDimobDrafts,
  type DimobContactInfo,
  type DimobRentalContract,
  type DimobSalesOperation,
} from './calc';

describe('computeCommission', () => {
  it('venda: total, líquida e saldo a partir do percentual informado', () => {
    const result = computeCommission({
      operationType: 'venda',
      propertyValue: 500_000,
      commissionPercent: 6,
      expenses: 2_000,
      amountReceived: 10_000,
    });
    expect(result.commissionTotal).toBe(30_000);
    expect(result.commissionNet).toBe(28_000);
    expect(result.balance).toBe(18_000);
  });

  it('sem percentual informado não inventa comissão', () => {
    const result = computeCommission({ operationType: 'venda', propertyValue: 500_000 });
    expect(result.commissionTotal).toBeNull();
    expect(result.commissionNet).toBeNull();
    expect(result.balance).toBeNull();
  });

  it('locação usa aluguel × percentual de administração quando informados', () => {
    const result = computeCommission({
      operationType: 'locacao',
      monthlyRent: 2_500,
      adminPercent: 10,
      propertyValue: 400_000,
      commissionPercent: 6,
    });
    expect(result.base).toBe(2_500);
    expect(result.percent).toBe(10);
    expect(result.commissionTotal).toBe(250);
  });

  it('locação sem % de administração cai para valor × percentual', () => {
    const result = computeCommission({
      operationType: 'locacao',
      monthlyRent: 2_500,
      propertyValue: 400_000,
      commissionPercent: 5,
    });
    expect(result.commissionTotal).toBe(20_000);
  });

  it('arredonda centavos', () => {
    const result = computeCommission({
      operationType: 'venda',
      propertyValue: 333_333,
      commissionPercent: 5.5,
    });
    expect(result.commissionTotal).toBe(18_333.32);
  });
});

describe('computeParticipants', () => {
  it('distribui a líquida pelos percentuais e expõe o restante', () => {
    const result = computeParticipants(
      [
        { name: 'Corretor', percent: 50 },
        { name: 'Imobiliária', percent: 30 },
      ],
      28_000,
    );
    expect(result.valid).toBe(true);
    expect(result.participants[0].amount).toBe(14_000);
    expect(result.participants[1].amount).toBe(8_400);
    expect(result.totalPercent).toBe(80);
    expect(result.remainingPercent).toBe(20);
  });

  it('soma acima de 100% é inválida', () => {
    const result = computeParticipants(
      [
        { name: 'A', percent: 70 },
        { name: 'B', percent: 40 },
      ],
      10_000,
    );
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('sem comissão líquida, valores ficam zerados mas percentuais valem', () => {
    const result = computeParticipants([{ name: 'A', percent: 100 }], null);
    expect(result.participants[0].amount).toBe(0);
    expect(result.valid).toBe(true);
  });
});

describe('aggregateMonthly', () => {
  it('agrupa por mês do fechamento e ignora canceladas e outros anos', () => {
    const months = aggregateMonthly(
      [
        {
          operation_type: 'venda',
          property_value: 500_000,
          commission_total: 30_000,
          amount_received: 30_000,
          commission_status: 'recebida',
          closed_at: '2026-03-15',
        },
        {
          operation_type: 'venda',
          property_value: 300_000,
          commission_total: 15_000,
          amount_received: 5_000,
          commission_status: 'parcialmente_recebida',
          closed_at: '2026-03-20',
        },
        {
          operation_type: 'venda',
          property_value: 999_000,
          commission_total: 99_000,
          amount_received: 0,
          commission_status: 'cancelada',
          closed_at: '2026-03-01',
        },
        {
          operation_type: 'venda',
          property_value: 100_000,
          commission_total: 5_000,
          amount_received: 5_000,
          commission_status: 'recebida',
          closed_at: '2025-03-01',
        },
        {
          operation_type: 'locacao',
          property_value: null,
          commission_total: 250,
          amount_received: 250,
          commission_status: 'recebida',
          closed_at: null,
        },
      ],
      2026,
    );
    expect(months).toHaveLength(12);
    expect(months[2]).toEqual({
      month: 3,
      operations: 2,
      salesValue: 800_000,
      commissionGenerated: 45_000,
      commissionReceived: 35_000,
    });
    expect(months[0].operations).toBe(0);
  });
});

describe('CPF/CNPJ', () => {
  it('valida dígitos verificadores', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('529.982.247-24')).toBe(false);
    expect(isValidCpf('111.111.111-11')).toBe(false);
    expect(isValidCpf(null)).toBe(false);
    expect(isValidCnpj('11.222.333/0001-81')).toBe(true);
    expect(isValidCnpj('11.222.333/0001-82')).toBe(false);
    expect(isValidCnpj('')).toBe(false);
  });

  it('hasValidDocument aceita CPF ou CNPJ', () => {
    expect(hasValidDocument({ cpf: '52998224725', cnpj: null })).toBe(true);
    expect(hasValidDocument({ cpf: null, cnpj: '11222333000181' })).toBe(true);
    expect(hasValidDocument({ cpf: '123', cnpj: null })).toBe(false);
    expect(hasValidDocument(null)).toBe(false);
    expect(hasValidDocument(undefined)).toBe(false);
  });
});

const rental: DimobRentalContract = {
  id: 'rc1',
  owner_id: 'owner1',
  tenant_id: 'tenant1',
  property_id: 'prop1',
  start_date: '2026-03-10',
  end_date: '2027-02-28',
  monthly_value: 2_000,
  admin_commission_percent: 10,
  status: 'active',
};

const sale: DimobSalesOperation = {
  id: 'op1',
  operation_type: 'venda',
  property_id: 'prop2',
  buyer_id: 'buyer1',
  seller_id: 'seller1',
  commission_total: 30_000,
  commission_status: 'recebida',
  closed_at: '2026-06-15',
};

describe('DIMOB consolidação', () => {
  it('meses vigentes do contrato dentro do ano', () => {
    expect(contractMonthsInYear('2026-03-10', '2027-02-28', 2026)).toEqual([
      3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);
    expect(contractMonthsInYear('2026-03-10', '2027-02-28', 2027)).toEqual([1, 2]);
    expect(contractMonthsInYear('2026-03-10', '2027-02-28', 2025)).toEqual([]);
  });

  it('gera um registro de locação por mês + intermediação da venda', () => {
    const drafts = consolidateDimob(2026, [rental], [sale]);
    expect(drafts).toHaveLength(11);
    const locacoes = drafts.filter((d) => d.record_type === 'locacao');
    expect(locacoes[0]).toMatchObject({
      month: 3,
      rent_value: 2_000,
      commission_value: 200,
      rental_contract_id: 'rc1',
    });
    const intermediacao = drafts.find((d) => d.record_type === 'intermediacao');
    expect(intermediacao).toMatchObject({
      month: 6,
      owner_id: 'seller1',
      tenant_id: 'buyer1',
      commission_value: 30_000,
      rent_value: null,
    });
  });

  it('sem % de administração no contrato, comissão fica null (não inventa)', () => {
    const drafts = consolidateDimob(
      2026,
      [{ ...rental, admin_commission_percent: null }],
      [],
    );
    expect(drafts[0].commission_value).toBeNull();
  });

  it('ignora contratos rascunho/cancelados e vendas canceladas', () => {
    const drafts = consolidateDimob(
      2026,
      [{ ...rental, status: 'draft' }],
      [{ ...sale, commission_status: 'cancelada' }],
    );
    expect(drafts).toHaveLength(0);
  });
});

describe('DIMOB validação e arquivo de teste', () => {
  const contacts = new Map<string, DimobContactInfo>([
    ['owner1', { full_name: 'Dona Maria', cpf: '529.982.247-25', cnpj: null }],
    ['tenant1', { full_name: 'João', cpf: null, cnpj: null }],
    ['seller1', { full_name: 'Empresa X', cpf: null, cnpj: '11.222.333/0001-81' }],
    ['buyer1', { full_name: 'Ana', cpf: '52998224725', cnpj: null }],
  ]);

  it('aponta locatário sem CPF/CNPJ e aceita registro completo', () => {
    const drafts = consolidateDimob(2026, [rental], [sale]);
    const validations = validateDimobDrafts(drafts, contacts);
    // 10 locações com locatário sem documento; intermediação completa.
    expect(validations).toHaveLength(10);
    expect(validations[0].issues.join(' ')).toContain('Locatário sem CPF/CNPJ válido');
  });

  it('arquivo de teste se declara PRUEBA/teste e traz totais', () => {
    const drafts = consolidateDimob(2026, [rental], [sale]);
    const text = buildDimobTestFile(2026, drafts, contacts, new Date('2027-01-10T12:00:00Z'));
    expect(text).toContain('ARQUIVO DE TESTE');
    expect(text).toContain('NAO SERVE PARA TRANSMISSAO');
    expect(text).toContain('intermediacao|2026|06|11222333000181|Empresa X|52998224725|Ana||30000.00');
    expect(text).toContain('TOTAL_ALUGUEIS|20000.00');
    expect(text).toContain('TOTAL_COMISSOES|32000.00');
  });
});

describe('rodízio', () => {
  it('circula pelos corretores a partir do índice salvo', () => {
    expect(pickNextBroker(['a', 'b', 'c'], 0)).toEqual({ brokerId: 'a', nextIndex: 1 });
    expect(pickNextBroker(['a', 'b', 'c'], 2)).toEqual({ brokerId: 'c', nextIndex: 3 });
    expect(pickNextBroker(['a', 'b', 'c'], 3)).toEqual({ brokerId: 'a', nextIndex: 1 });
    expect(pickNextBroker([], 0)).toBeNull();
  });
});

describe('prazos de regularização', () => {
  const today = new Date(2026, 11, 14); // 14/12/2026 local
  it('classifica vencido, crítico, atenção e ok', () => {
    expect(deadlineAlert('2026-12-10', today)).toEqual({ level: 'vencido', days: -4 });
    expect(deadlineAlert('2026-12-20', today).level).toBe('critico');
    expect(deadlineAlert('2027-01-10', today).level).toBe('atencao');
    expect(deadlineAlert('2027-06-01', today).level).toBe('ok');
    expect(deadlineAlert(null, today)).toEqual({ level: 'sem_prazo', days: null });
  });
});
