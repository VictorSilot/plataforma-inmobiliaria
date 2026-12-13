/**
 * Perfis do sistema.
 *
 * O banco de dados guarda o nome do perfil EM ESPANHOL em roles.name
 * (administrador, corredor, asistente, financiero, perito) — ver a
 * migração 002 e a função seed_system_roles(). Esses valores são dados
 * e NÃO mudam com a tradução da interface; a etiqueta visível é `label`
 * (Administrador, Corretor, Assistente, Financeiro, Perito). Quando o
 * código precisa de uma chave de programa, usa este mapa:
 *
 *   administrador -> admin
 *   corredor      -> broker
 *   asistente     -> assistant
 *   financiero    -> financial
 *   perito        -> appraiser
 *
 * Decisão da Etapa 2: a chave do perfil financiero é `financial` (não
 * `finance`) e a do asistente é `assistant` (não `viewer`). Não se criam
 * perfis fora desta lista sem confirmação de Victor.
 */

export type RoleKey = 'admin' | 'broker' | 'assistant' | 'financial' | 'appraiser';

export interface RoleDefinition {
  /** Nome semilla em espanhol, tal como é guardado em roles.name (dado, não traduzir). */
  name: string;
  /** Chave de programa. */
  key: RoleKey;
  /** Etiqueta visível na interface, em pt-BR. */
  label: string;
  description: string;
}

export const SYSTEM_ROLES: RoleDefinition[] = [
  {
    name: 'administrador',
    key: 'admin',
    label: 'Administrador',
    description: 'Gerencia usuários, perfis e a configuração da empresa. Vê todos os dados.',
  },
  {
    name: 'corredor',
    key: 'broker',
    label: 'Corretor',
    description: 'Gerencia suas captações e operações atribuídas.',
  },
  {
    name: 'asistente',
    key: 'assistant',
    label: 'Assistente',
    description: 'Apoio operacional: agenda, registros e acompanhamento.',
  },
  {
    name: 'financiero',
    key: 'financial',
    label: 'Financeiro',
    description: 'Gerencia cobranças, pagamentos e os relatórios financeiros.',
  },
  {
    name: 'perito',
    key: 'appraiser',
    label: 'Perito',
    description: 'Realiza avaliações e perícias judiciais atribuídas.',
  },
];

const BY_NAME = new Map(SYSTEM_ROLES.map((r) => [r.name, r]));
const BY_KEY = new Map(SYSTEM_ROLES.map((r) => [r.key, r]));

/** Resolve a definição de um perfil a partir do nome em espanhol (roles.name). */
export function roleByName(name: string): RoleDefinition | undefined {
  return BY_NAME.get(name);
}

/** Resolve a definição de um perfil a partir da chave de programa. */
export function roleByKey(key: RoleKey): RoleDefinition {
  const role = BY_KEY.get(key);
  if (!role) throw new Error(`Perfil desconhecido: ${key}`);
  return role;
}

/** A lista de nomes de perfil (espanhol) inclui a chave indicada? */
export function hasRole(roleNames: string[], key: RoleKey): boolean {
  const role = BY_KEY.get(key);
  if (!role) return false;
  return roleNames.includes(role.name);
}

/** A lista de nomes de perfil (espanhol) inclui ao menos uma das chaves? */
export function hasAnyRole(roleNames: string[], keys: RoleKey[]): boolean {
  return keys.some((key) => hasRole(roleNames, key));
}

/** Dois ids pertencem à mesma empresa? Comparação defensiva. */
export function isSameCompany(a: string | null | undefined, b: string | null | undefined): boolean {
  return Boolean(a && b && a === b);
}
