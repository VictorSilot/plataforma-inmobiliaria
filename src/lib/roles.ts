/**
 * Roles del sistema.
 *
 * La base de datos guarda el nombre del rol EN ESPAÑOL en roles.name
 * (administrador, corredor, asistente, financiero, perito) — ver la
 * migracion 002 y la funcion seed_system_roles(). Cuando el codigo
 * necesita una clave de programa, usa este mapa:
 *
 *   administrador -> admin
 *   corredor      -> broker
 *   asistente     -> assistant
 *   financiero    -> financial
 *   perito        -> appraiser
 *
 * Decision de la Etapa 2 (resuelve la nota pendiente de la Etapa 1):
 * la clave del rol financiero es `financial` (no `finance`) y la del
 * asistente es `assistant` (no `viewer`). No se crean roles fuera de
 * esta lista sin confirmacion de Victor.
 */

export type RoleKey = 'admin' | 'broker' | 'assistant' | 'financial' | 'appraiser';

export interface RoleDefinition {
  /** Nombre semilla en español, tal como se guarda en roles.name. */
  name: string;
  /** Clave de programa. */
  key: RoleKey;
  /** Etiqueta para la interfaz (igual al nombre semilla). */
  label: string;
  description: string;
}

export const SYSTEM_ROLES: RoleDefinition[] = [
  {
    name: 'administrador',
    key: 'admin',
    label: 'Administrador',
    description: 'Gestiona usuarios, roles y la configuración de la empresa. Ve todos los datos.',
  },
  {
    name: 'corredor',
    key: 'broker',
    label: 'Corredor',
    description: 'Gestiona sus captaciones y operaciones asignadas.',
  },
  {
    name: 'asistente',
    key: 'assistant',
    label: 'Asistente',
    description: 'Apoyo operativo: agenda, registros y seguimiento.',
  },
  {
    name: 'financiero',
    key: 'financial',
    label: 'Financiero',
    description: 'Gestiona cobros, pagos y los informes financieros.',
  },
  {
    name: 'perito',
    key: 'appraiser',
    label: 'Perito',
    description: 'Realiza avalúos y pericias judiciales asignados.',
  },
];

const BY_NAME = new Map(SYSTEM_ROLES.map((r) => [r.name, r]));
const BY_KEY = new Map(SYSTEM_ROLES.map((r) => [r.key, r]));

/** Resuelve la definición de un rol a partir de su nombre en español (roles.name). */
export function roleByName(name: string): RoleDefinition | undefined {
  return BY_NAME.get(name);
}

/** Resuelve la definición de un rol a partir de su clave de programa. */
export function roleByKey(key: RoleKey): RoleDefinition {
  const role = BY_KEY.get(key);
  if (!role) throw new Error(`Rol desconocido: ${key}`);
  return role;
}

/** ¿La lista de nombres de rol (español) incluye la clave indicada? */
export function hasRole(roleNames: string[], key: RoleKey): boolean {
  const role = BY_KEY.get(key);
  if (!role) return false;
  return roleNames.includes(role.name);
}

/** ¿La lista de nombres de rol (español) incluye al menos una de las claves? */
export function hasAnyRole(roleNames: string[], keys: RoleKey[]): boolean {
  return keys.some((key) => hasRole(roleNames, key));
}

/** ¿Dos listas de roles pertenecen a la misma empresa? Comparación defensiva. */
export function isSameCompany(a: string | null | undefined, b: string | null | undefined): boolean {
  return Boolean(a && b && a === b);
}
