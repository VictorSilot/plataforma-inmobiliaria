import { describe, expect, it } from 'vitest';
import { buildContractData, extractVariables, fillTemplate, formatAddress } from '../../../src/features/contratos/services/variables';
import type { ContractParty, ContractProperty } from '../../../src/features/contratos/types';

describe('variáveis de modelo', () => {
  it('extrai as variáveis do corpo em ordem e sem repetir', () => {
    const body =
      'Locatário: {{inquilino_nombre}}.\nImóvel: {{ inmueble_direccion }}.\nValor: {{valor_alquiler}} e de novo {{inquilino_nombre}}.';
    expect(extractVariables(body)).toEqual(['inquilino_nombre', 'inmueble_direccion', 'valor_alquiler']);
  });

  it('retorna uma lista vazia quando o corpo não tem marcadores', () => {
    expect(extractVariables('Texto sem variáveis.')).toEqual([]);
  });

  it('preenche os marcadores com dados reais e formata valores e datas', () => {
    const body =
      'Locatário: {{inquilino_nombre}}.\nImóvel: {{inmueble_direccion}}.\nValor: {{valor_alquiler}}.\nInício: {{fecha_inicio}}.';
    const { text, missing } = fillTemplate(
      body,
      {
        inquilino_nombre: 'Maria de Teste',
        inmueble_direccion: 'Rua Brasil 616, Centro, Campo Grande - MS',
        valor_alquiler: 1800,
        fecha_inicio: '2026-12-10',
      },
      [{ key: 'valor_alquiler', label: 'Valor', type: 'money', required: true }],
    );
    expect(text).toContain('Locatário: Maria de Teste.');
    expect(text).toContain('Imóvel: Rua Brasil 616, Centro, Campo Grande - MS.');
    expect(text).toMatch(/Valor: R\$\s*1\.800,00\./);
    expect(text).toContain('Início: 10/12/2026.');
    expect(missing).toEqual([]);
  });

  it('deixa visíveis as variáveis sem valor e as informa como faltantes', () => {
    const body = 'Locatário: {{inquilino_nombre}}.\nFiador: {{fiador_nombre}}.\nValor: {{valor_alquiler}}.';
    const { text, missing } = fillTemplate(body, { inquilino_nombre: 'Maria de Teste' });
    expect(text).toContain('Locatário: Maria de Teste.');
    // Nunca se inventa um valor: o marcador fica visível.
    expect(text).toContain('Fiador: {{fiador_nombre}}.');
    expect(text).toContain('Valor: {{valor_alquiler}}.');
    expect(missing).toEqual(['fiador_nombre', 'valor_alquiler']);
  });

  it('não substitui variáveis parecidas nem parciais', () => {
    const { text } = fillTemplate('{{inquilino_nombre}} vs {{locatario}}.', {
      inquilino_nombre: 'Ana',
    });
    expect(text).toBe('Ana vs {{locatario}}.');
  });
});

describe('buildContractData', () => {
  const client: ContractParty = {
    id: 'client-1',
    full_name: 'Maria de Teste',
    cpf: '123.456.789-00',
    cnpj: null,
    rg: '1234567',
    email: 'maria@exemplo.invalid',
    phone: '+55 67 99999-0001',
    whatsapp: null,
    address_street: 'Rua das Flores',
    address_number: '123',
    address_complement: 'Apto 4',
    address_neighborhood: 'Centro',
    address_city: 'Campo Grande',
    address_state: 'MS',
    address_zip_code: '79000-000',
  };
  const owner: ContractParty = {
    ...client,
    id: 'owner-1',
    full_name: 'João Proprietário',
    cpf: '987.654.321-00',
    email: 'joao@exemplo.invalid',
    phone: '+55 67 99999-0002',
  };
  const property: ContractProperty = {
    id: 'prop-1',
    code: 'APT-9001',
    title: 'Apartamento de teste',
    type: 'apartment',
    purpose: 'rent',
    status: 'available',
    owner_id: 'owner-1',
    address_street: 'Rua Brasil',
    address_number: '616',
    address_complement: null,
    address_neighborhood: 'Centro',
    address_city: 'Campo Grande',
    address_state: 'MS',
    address_zip_code: '79000-000',
    bedrooms: 2,
    bathrooms: 1,
    suites: 1,
    garages: 1,
    total_area_m2: 75,
    built_area_m2: 60,
    commercial_code: 'APT-9001',
    sale_price: 350000,
    rent_price: 1800,
    condo_fee: 350,
  };

  it('preenche cliente, proprietário, imóvel e empresa com dados reais', () => {
    const data = buildContractData({
      company: {
        id: 'comp-1',
        legal_name: 'Inmobiliaria Demo LTDA',
        trade_name: 'Inmobiliaria Demo',
        cnpj: '00.000.000/0001-00',
        creci_juridico: 'CRECI-00000',
        email: 'demo@exemplo.invalid',
        phone: '+55 67 99999-0000',
        address_street: 'Rua Brasil',
        address_number: '616',
        address_complement: null,
        address_neighborhood: 'Centro',
        address_city: 'Campo Grande',
        address_state: 'MS',
        address_zip_code: '79000-000',
      },
      client,
      owner,
      property,
      broker: { id: 'broker-1', creci: '012345', creci_state: 'MS', full_name: 'Carlos Corretor' },
    });
    expect(data.empresa_nombre).toBe('Inmobiliaria Demo');
    expect(data.cliente_nombre).toBe('Maria de Teste');
    // inquilino_nombre é alias de cliente_nombre.
    expect(data.inquilino_nombre).toBe('Maria de Teste');
    expect(data.cliente_cpf).toBe('123.456.789-00');
    expect(data.propietario_nombre).toBe('João Proprietário');
    expect(data.inmueble_codigo).toBe('APT-9001');
    expect(data.inmueble_direccion).toBe('Rua Brasil, 616, Centro, Campo Grande - MS, CEP 79000-000');
    expect(data.valor_alquiler).toBe(1800);
    expect(data.valor_venta).toBe(350000);
    expect(data.valor_condominio).toBe(350);
    expect(data.corredor_nombre).toBe('Carlos Corretor');
    expect(data.corredor_creci).toBe('012345 MS');
    expect(data.fecha_hoy).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('deriva fecha_fin a partir de fecha_inicio + plazo_meses e respeita o escrito pelo usuário', () => {
    const data = buildContractData({
      client,
      property,
      extra: { fecha_inicio: '2026-12-10', plazo_meses: 12 },
    });
    expect(data.fecha_fin).toBe('2027-12-09');

    const explicit = buildContractData({
      client,
      property,
      extra: { fecha_inicio: '2026-12-10', plazo_meses: 12, fecha_fin: '2027-12-31' },
    });
    expect(explicit.fecha_fin).toBe('2027-12-31');
  });

  it('os valores escritos pelo usuário têm prioridade sobre o preenchido automaticamente', () => {
    const data = buildContractData({
      client,
      property,
      extra: { valor_alquiler: 2000 },
    });
    expect(data.valor_alquiler).toBe(2000);
  });

  it('sem entidades, os dados ficam em null (nunca inventados)', () => {
    const data = buildContractData({});
    expect(data.cliente_nombre).toBeNull();
    expect(data.valor_alquiler).toBeNull();
    expect(data.inmueble_direccion).toBeNull();
  });
});

describe('formatAddress', () => {
  it('une as partes disponíveis e omite as vazias', () => {
    expect(
      formatAddress({
        street: 'Rua Brasil',
        number: '616',
        complement: null,
        neighborhood: 'Centro',
        city: 'Campo Grande',
        state: 'MS',
        zipCode: null,
      }),
    ).toBe('Rua Brasil, 616, Centro, Campo Grande - MS');
    expect(
      formatAddress({
        street: null,
        number: null,
        complement: null,
        neighborhood: null,
        city: null,
        state: null,
        zipCode: null,
      }),
    ).toBeNull();
  });
});

describe('aliases pt-BR CRECI-MS (Etapa 21)', () => {
  it('preenche empresa, partes, fiador, imóvel e data de assinatura de hoje', () => {
    const party = (id: string, name: string) => ({
      id, full_name: name, cpf: '111.111.111-11', cnpj: null, rg: null,
      email: null, phone: null, whatsapp: null, address_street: null,
      address_number: null, address_complement: null, address_neighborhood: null,
      address_city: null, address_state: null, address_zip_code: null,
    });
    const data = buildContractData({
      company: {
        id: 'c1', legal_name: 'Mariel López Imóveis LTDA', trade_name: 'Mariel López',
        cnpj: '00.000.000/0001-00', creci_juridico: 'CRECI-14471',
        email: null, phone: null, address_street: 'Rua A', address_number: '1',
        address_complement: null, address_neighborhood: 'Centro',
        address_city: 'Campo Grande', address_state: 'MS', address_zip_code: '79000-000',
      },
      client: party('cli', 'Cliente Teste'),
      owner: party('own', 'Proprietário Teste'),
      guarantor: party('gua', 'Fiador Teste'),
      broker: { id: 'b1', creci: '12345', creci_state: 'MS', full_name: 'Corretora Teste' },
      property: {
        id: 'p1', code: 'IM-1', title: 'Casa', type: 'house', purpose: 'rent',
        status: 'available', owner_id: 'own', address_street: 'Rua B', address_number: '2',
        address_complement: null, address_neighborhood: 'Bairro', address_city: 'Campo Grande',
        address_state: 'MS', address_zip_code: '79000-000', bedrooms: 3, bathrooms: 2,
        suites: 1, garages: 2, total_area_m2: 200, built_area_m2: 120,
        commercial_code: 'ML-001', sale_price: 500000, rent_price: 2500, condo_fee: null,
      },
    });
    expect(data.empresa_nome).toBe('Mariel López');
    expect(data.empresa_creci).toBe('CRECI-14471');
    expect(data.locador_nome).toBe('Proprietário Teste');
    expect(data.locatario_nome).toBe('Cliente Teste');
    expect(data.fiador_nome).toBe('Fiador Teste');
    expect(data.corretor_creci).toBe('12345 MS');
    expect(data.imovel_codigo).toBe('ML-001');
    expect(data.valor_aluguel).toBe(2500);
    expect(data.cidade).toBe('Campo Grande');
    expect(data.data_assinatura).toBe(new Date().toISOString().slice(0, 10));
    const outra = buildContractData({ signingDate: '2026-12-20' });
    expect(outra.data_assinatura).toBe('2026-12-20');
  });
});
