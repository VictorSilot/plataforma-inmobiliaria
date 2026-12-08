import { describe, expect, it } from 'vitest';
import { buildContractData, extractVariables, fillTemplate, formatAddress } from '../../../src/features/contratos/services/variables';
import type { ContractParty, ContractProperty } from '../../../src/features/contratos/types';

describe('variables de plantilla', () => {
  it('extrae las variables del cuerpo en orden y sin repetir', () => {
    const body =
      'Inquilino: {{inquilino_nombre}}.\nInmueble: {{ inmueble_direccion }}.\nValor: {{valor_alquiler}} y de nuevo {{inquilino_nombre}}.';
    expect(extractVariables(body)).toEqual(['inquilino_nombre', 'inmueble_direccion', 'valor_alquiler']);
  });

  it('devuelve una lista vacía cuando el cuerpo no tiene marcadores', () => {
    expect(extractVariables('Texto sin variables.')).toEqual([]);
  });

  it('rellena los marcadores con datos reales y formatea dinero y fechas', () => {
    const body =
      'Inquilino: {{inquilino_nombre}}.\nInmueble: {{inmueble_direccion}}.\nValor: {{valor_alquiler}}.\nInicio: {{fecha_inicio}}.';
    const { text, missing } = fillTemplate(
      body,
      {
        inquilino_nombre: 'María de Prueba',
        inmueble_direccion: 'Rua Brasil 616, Centro, Campo Grande - MS',
        valor_alquiler: 1800,
        fecha_inicio: '2026-12-10',
      },
      [{ key: 'valor_alquiler', label: 'Valor', type: 'money', required: true }],
    );
    expect(text).toContain('Inquilino: María de Prueba.');
    expect(text).toContain('Inmueble: Rua Brasil 616, Centro, Campo Grande - MS.');
    expect(text).toMatch(/Valor: R\$\s*1\.800,00\./);
    expect(text).toContain('Inicio: 10/12/2026.');
    expect(missing).toEqual([]);
  });

  it('deja visibles las variables sin valor y las informa como faltantes', () => {
    const body = 'Inquilino: {{inquilino_nombre}}.\nFiador: {{fiador_nombre}}.\nValor: {{valor_alquiler}}.';
    const { text, missing } = fillTemplate(body, { inquilino_nombre: 'María de Prueba' });
    expect(text).toContain('Inquilino: María de Prueba.');
    // Nunca se inventa un valor: el marcador queda visible.
    expect(text).toContain('Fiador: {{fiador_nombre}}.');
    expect(text).toContain('Valor: {{valor_alquiler}}.');
    expect(missing).toEqual(['fiador_nombre', 'valor_alquiler']);
  });

  it('no sustituye variables parecidas ni parciales', () => {
    const { text } = fillTemplate('{{inquilino_nombre}} vs {{inquilino}}.', {
      inquilino_nombre: 'Ana',
    });
    expect(text).toBe('Ana vs {{inquilino}}.');
  });
});

describe('buildContractData', () => {
  const client: ContractParty = {
    id: 'client-1',
    full_name: 'María de Prueba',
    cpf: '123.456.789-00',
    cnpj: null,
    rg: '1234567',
    email: 'maria@ejemplo.invalid',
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
    full_name: 'João Propietario',
    cpf: '987.654.321-00',
    email: 'joao@ejemplo.invalid',
    phone: '+55 67 99999-0002',
  };
  const property: ContractProperty = {
    id: 'prop-1',
    code: 'APT-9001',
    title: 'Apartamento de prueba',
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
    total_area_m2: 75,
    sale_price: 350000,
    rent_price: 1800,
    condo_fee: 350,
  };

  it('rellena cliente, propietario, inmueble y empresa con datos reales', () => {
    const data = buildContractData({
      company: {
        id: 'comp-1',
        legal_name: 'Inmobiliaria Demo LTDA',
        trade_name: 'Inmobiliaria Demo',
        email: 'demo@ejemplo.invalid',
        phone: '+55 67 99999-0000',
      },
      client,
      owner,
      property,
      broker: { id: 'broker-1', creci: '012345', creci_state: 'MS', full_name: 'Carlos Corretor' },
    });
    expect(data.empresa_nombre).toBe('Inmobiliaria Demo');
    expect(data.cliente_nombre).toBe('María de Prueba');
    // inquilino_nombre es alias de cliente_nombre.
    expect(data.inquilino_nombre).toBe('María de Prueba');
    expect(data.cliente_cpf).toBe('123.456.789-00');
    expect(data.propietario_nombre).toBe('João Propietario');
    expect(data.inmueble_codigo).toBe('APT-9001');
    expect(data.inmueble_direccion).toBe('Rua Brasil, 616, Centro, Campo Grande - MS, CEP 79000-000');
    expect(data.valor_alquiler).toBe(1800);
    expect(data.valor_venta).toBe(350000);
    expect(data.valor_condominio).toBe(350);
    expect(data.corredor_nombre).toBe('Carlos Corretor');
    expect(data.corredor_creci).toBe('012345 MS');
    expect(data.fecha_hoy).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('deriva fecha_fin desde fecha_inicio + plazo_meses y respeta lo escrito por el usuario', () => {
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

  it('los valores escritos por el usuario tienen prioridad sobre lo autocompletado', () => {
    const data = buildContractData({
      client,
      property,
      extra: { valor_alquiler: 2000 },
    });
    expect(data.valor_alquiler).toBe(2000);
  });

  it('sin entidades, los datos quedan en null (nunca inventados)', () => {
    const data = buildContractData({});
    expect(data.cliente_nombre).toBeNull();
    expect(data.valor_alquiler).toBeNull();
    expect(data.inmueble_direccion).toBeNull();
  });
});

describe('formatAddress', () => {
  it('une las partes disponibles y omite las vacías', () => {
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
