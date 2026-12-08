import { describe, expect, it } from 'vitest';
import { hasAnyRole, hasRole, isSameCompany, roleByKey, roleByName, SYSTEM_ROLES } from './roles';

describe('SYSTEM_ROLES (nombres semilla en español, claves de programa)', () => {
  it('define exactamente los 5 roles del sistema', () => {
    expect(SYSTEM_ROLES.map((r) => r.name)).toEqual([
      'administrador',
      'corredor',
      'asistente',
      'financiero',
      'perito',
    ]);
  });

  it('resuelve la clave financial para financiero y assistant para asistente', () => {
    expect(roleByName('financiero')?.key).toBe('financial');
    expect(roleByName('asistente')?.key).toBe('assistant');
    expect(roleByName('administrador')?.key).toBe('admin');
    expect(roleByName('corredor')?.key).toBe('broker');
    expect(roleByName('perito')?.key).toBe('appraiser');
  });

  it('roleByKey resuelve en sentido inverso', () => {
    expect(roleByKey('financial').name).toBe('financiero');
    expect(roleByKey('assistant').name).toBe('asistente');
  });

  it('roleByName devuelve undefined para un rol inexistente', () => {
    expect(roleByName('superusuario')).toBeUndefined();
  });
});

describe('hasRole / hasAnyRole (guardas de la interfaz)', () => {
  it('detecta un rol por su clave aunque la lista guarde nombres en español', () => {
    expect(hasRole(['administrador'], 'admin')).toBe(true);
    expect(hasRole(['financiero'], 'financial')).toBe(true);
    expect(hasRole(['corredor'], 'financial')).toBe(false);
    expect(hasRole([], 'admin')).toBe(false);
  });

  it('hasAnyRole acepta si al menos una clave coincide', () => {
    expect(hasAnyRole(['asistente'], ['admin', 'assistant'])).toBe(true);
    expect(hasAnyRole(['perito'], ['admin', 'financial'])).toBe(false);
  });
});

describe('isSameCompany (comparación defensiva de tenant)', () => {
  it('compara identificadores de empresa', () => {
    expect(isSameCompany('a', 'a')).toBe(true);
    expect(isSameCompany('a', 'b')).toBe(false);
    expect(isSameCompany(null, 'a')).toBe(false);
    expect(isSameCompany(undefined, undefined)).toBe(false);
  });
});
