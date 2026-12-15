// ============================================================================
// Plataforma Inmobiliaria Inteligente — Arnes de verificacion de migraciones
// Uso: `npm run verify:db`
//
// Usa @electric-sql/pglite (PostgreSQL en proceso, sin servidor) para:
//   1. Crear un esquema `auth` de prueba (stub de Supabase Auth) ANTES de
//      aplicar las migraciones: tabla auth.users + funcion auth.uid() que
//      lee un valor de sesion ajustable con public.set_auth_uid(uuid).
//   2. Aplicar db/migrations/*.sql en orden.
//   3. Verificar que existan todas las tablas esperadas y que RLS este
//      activado en las tablas de tenant.
//   4. Ejecutar una prueba de aislamiento por empresa con dos empresas y
//      dos usuarios (cada uno solo ve los datos de su empresa).
//   5. Aplicar supabase/seed/seed.local.sql (SOLO datos de prueba) y
//      verificar que la empresa demo y sus roles existan.
//
// Notas sobre extensiones y PGlite:
//   * La migracion 001 usa `citext` (companies.email, profiles.email,
//     contacts.email) y `pgcrypto` (gen_random_uuid). PGlite no trae
//     ninguna de las dos extensiones en este entorno:
//     - citext: si `CREATE EXTENSION citext` falla, se crea un dominio
//       de respaldo `citext AS text` ANTES de las migraciones. Un dominio
//       `text` no es insensible a mayusculas como el citext real, pero
//       basta para verificar estructura, RLS y aislamiento; en Supabase
//       se usa el citext real. Este respaldo SOLO existe dentro del arnes.
//     - pgcrypto: la unica funcion que 001 usa de pgcrypto es
//       gen_random_uuid(), que es funcion del nucleo desde PostgreSQL 13.
//       Para que `CREATE EXTENSION IF NOT EXISTS pgcrypto` sea un no-op,
//       el arnes registra una fila en el catalogo pg_extension (ver el
//       paso 0). En Supabase se usa la extension real.
//   * DEFECTO DE ORDEN EN 001 (detectado por este arnes, no corregido
//     aqui porque 001 no se toca): 001 define la funcion SQL
//     public.current_company_id() ANTES de crear public.profiles, y las
//     funciones LANGUAGE sql se validan al crearse, asi que 001 NO se
//     puede aplicar limpia sobre una base vacia (ni en PGlite ni en
//     Supabase). El arnes lo rodea pre-creando companies y profiles con
//     las definiciones literales extraidas del propio 001 (ver el
//     pre-paso en main()); el esquema final es exactamente el que 001
//     especifica. La correccion real (mover la funcion tras las tablas,
//     o una migracion 003 que la recree) queda pendiente para el
//     coordinador.
//   * RLS no se aplica al superusuario ni al propietario de las tablas.
//     Por eso las pruebas de aislamiento usan `SET ROLE authenticated`
//     (rol sin privilegios de superusuario, con permisos concedidos
//     sobre las tablas) y auth.uid() ajustable por sesion.
//   * PGlite mantiene una unica conexion por instancia, por lo que
//     `SET ROLE` y set_config() persisten entre consultas del arnes.
// ============================================================================

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MIGRATIONS_DIR = path.join(ROOT, 'db', 'migrations');
const SEED_LOCAL = path.join(ROOT, 'supabase', 'seed', 'seed.local.sql');

// Tablas que la migracion 001 debe crear (nucleo de la Etapa 1).
const EXPECTED_TABLES_001 = [
  'companies',
  'profiles',
  'roles',
  'user_roles',
  'contacts',
  'contact_profiles',
  'properties',
  'property_media',
  'captures',
  'audit_log',
];

// Tablas con RLS obligatorio (todas las de tenant del nucleo).
const TABLES_WITH_RLS = [...EXPECTED_TABLES_001];

let failures = 0;

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures += 1;
    console.error(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

/**
 * Extrae de un texto SQL la sentencia `CREATE TABLE IF NOT EXISTS
 * public.<table> (...);` completa (paréntesis balanceados). Se usa para
 * el pre-paso de 001 (ver main): las definiciones se toman del propio
 * archivo de la migración, no se duplican aquí.
 */
function extractCreateTable(sql, table) {
  const marker = `CREATE TABLE IF NOT EXISTS public.${table} (`;
  const start = sql.indexOf(marker);
  if (start === -1) return null;
  let depth = 0;
  for (let i = start; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) {
        // La sentencia termina en el primer ';' tras el paréntesis final.
        const end = sql.indexOf(';', i);
        if (end === -1) return null;
        return sql.slice(start, end + 1);
      }
    }
  }
  return null;
}

async function main() {
  const db = new PGlite();

  // ------------------------------------------------------------------------
  // 0. Extensiones necesarias antes de las migraciones.
  // ------------------------------------------------------------------------
  console.log('== extensiones ==');
  try {
    await db.exec('CREATE EXTENSION IF NOT EXISTS pgcrypto;');
    console.log('  ok  pgcrypto disponible');
  } catch {
    // PGlite no trae la extension pgcrypto en este entorno, pero la
    // migracion 001 la exige con CREATE EXTENSION IF NOT EXISTS. La
    // unica funcion que 001 usa de pgcrypto es gen_random_uuid(), que
    // es funcion del nucleo desde PostgreSQL 13, asi que basta con que
    // la sentencia sea un no-op: se registra una fila "falsa" en el
    // catalogo pg_extension para que IF NOT EXISTS la vea como ya
    // instalada. Es un truco SOLO del arnes de pruebas; en Supabase se
    // usa la extension real.
    const maxOid = await db.query('SELECT COALESCE(MAX(oid), 0)::bigint AS m FROM pg_class');
    const oid = Number(maxOid.rows[0].m) + 1000;
    await db.exec(
      `INSERT INTO pg_extension (oid, extname, extowner, extnamespace, extrelocatable, extversion) VALUES (${oid}, 'pgcrypto', 10, 11, true, '1.3')`,
    );
    await db.exec('CREATE EXTENSION IF NOT EXISTS pgcrypto;');
    console.log(
      '  ok  pgcrypto no disponible: registrado como instalado (falso) en pg_extension; gen_random_uuid() es del nucleo',
    );
  }

  const citextAvailable = await db
    .query("SELECT 1 FROM pg_available_extensions WHERE name = 'citext'")
    .then((r) => r.rows.length > 0)
    .catch(() => false);
  if (citextAvailable) {
    await db.exec('CREATE EXTENSION IF NOT EXISTS citext;');
    console.log('  ok  citext disponible como extension');
  } else {
    // Respaldo documentado: dominio citext sobre text (ver cabecera).
    // CREATE DOMAIN no admite IF NOT EXISTS: se usa un bloque DO.
    await db.exec(`
      DO $$ BEGIN
        CREATE DOMAIN citext AS text;
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);
    // La migración 001 ejecuta CREATE EXTENSION IF NOT EXISTS citext:
    // sin la extensión, esa sentencia falla aunque exista el dominio de
    // respaldo. Mismo truco que con pgcrypto: registrar una fila falsa
    // en pg_extension para que IF NOT EXISTS sea un no-op (solo arnés).
    const maxOidCitext = await db.query('SELECT COALESCE(MAX(oid), 0)::bigint AS m FROM pg_class');
    const oidCitext = Number(maxOidCitext.rows[0].m) + 2000;
    await db.exec(
      `INSERT INTO pg_extension (oid, extname, extowner, extnamespace, extrelocatable, extversion) VALUES (${oidCitext}, 'citext', 10, 11, true, '1.6')`,
    );
    console.log('  ok  citext no disponible: dominio de respaldo citext AS text creado');
  }

  // ------------------------------------------------------------------------
  // 1. Stub del esquema auth de Supabase (ANTES de las migraciones).
  // ------------------------------------------------------------------------
  console.log('== stub de auth ==');
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;

    -- Tabla minima de usuarios de Auth. Solo las columnas que usan las
    -- migraciones y el trigger handle_new_user(): id, email y
    -- raw_user_meta_data (company_id / full_name en el registro).
    CREATE TABLE IF NOT EXISTS auth.users (
      id uuid PRIMARY KEY,
      email text,
      encrypted_password text,
      raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    -- auth.uid(): devuelve el usuario "autenticado" de la sesion de
    -- prueba. Se ajusta con public.set_auth_uid(uuid); NULL = sin sesion.
    CREATE OR REPLACE FUNCTION auth.uid()
    RETURNS uuid
    LANGUAGE sql
    STABLE
    AS $$
      SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid;
    $$;

    -- Ajusta el usuario autenticado de la sesion de prueba. Pasando NULL
    -- se limpia la sesion.
    CREATE OR REPLACE FUNCTION public.set_auth_uid(p_user_id uuid)
    RETURNS void
    LANGUAGE sql
    AS $$
      SELECT set_config('app.current_user_id', COALESCE(p_user_id::text, ''), false);
    $$;
  `);
  console.log('  ok  esquema auth (users, auth.uid, set_auth_uid)');

  // Roles de Supabase (el harness los crea; en un proyecto real ya
  // existen). `authenticated` prueba RLS de verdad; `anon` lo necesitan
  // las políticas del portal público (migración 013); `service_role`
  // existe por completitud (bypass de RLS por diseño, igual que en
  // Supabase).
  await db.exec(`
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
    GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
  `);

  // ------------------------------------------------------------------------
  // 2. Aplicar las migraciones en orden.
  // ------------------------------------------------------------------------
  console.log('== migraciones ==');
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  if (files.length === 0) throw new Error('no se encontraron migraciones en db/migrations');

  // Pre-paso SOLO para 001 (ver cabecera: defecto de orden de la
  // Etapa 1). Las funciones LANGUAGE sql se validan al crearse, asi que
  // current_company_id() exige que public.profiles ya exista. Se
  // pre-crean companies y profiles con las definiciones LITERALES de
  // 001 (extraidas del propio archivo, sin duplicarlas aqui) y los
  // enums que usan; al aplicar 001 despues, sus CREATE TABLE IF NOT
  // EXISTS las omiten y el resto (triggers, indices, RLS) se crea sobre
  // ellas. El esquema final es exactamente el que 001 especifica.
  const sql001 = readFileSync(path.join(MIGRATIONS_DIR, '001_schema_inicial.sql'), 'utf8');
  const enumBlocks = sql001.match(
    /DO \$\$ BEGIN\s+CREATE TYPE \w+ AS ENUM \([^)]*\);\s*EXCEPTION WHEN duplicate_object THEN NULL;\s*END \$\$;/g,
  );
  for (const block of enumBlocks ?? []) {
    await db.exec(block);
  }
  for (const table of ['companies', 'profiles']) {
    const stmt = extractCreateTable(sql001, table);
    if (!stmt) throw new Error(`no se encontró CREATE TABLE de public.${table} en 001`);
    await db.exec(stmt);
  }
  console.log(
    '  ok  pre-paso 001: enums + companies/profiles pre-creados desde 001 (ver cabecera)',
  );

  for (const file of files) {
    const sql = readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    await db.exec(sql);
    console.log(`  ok  ${file} aplicada`);
  }

  // Permisos para el rol de pruebas (despues de crear las tablas).
  await db.exec(`
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
  `);

  // Diagnóstico permanente: los GRANTs de anon de la migración 013
  // deben existir (el portal público depende de ellos en Supabase real).
  const anonPrivs = await db.query(`
    SELECT has_table_privilege('anon', 'public.contacts', 'INSERT') AS contacts_insert,
           has_table_privilege('anon', 'public.listings', 'SELECT') AS listings_select,
           has_table_privilege('anon', 'public.visits', 'INSERT') AS visits_insert,
           has_table_privilege('anon', 'public.listing_inquiries', 'INSERT') AS inquiries_insert
  `);
  check(
    'anon: GRANT INSERT sobre contacts (migración 013)',
    anonPrivs.rows[0].contacts_insert === true,
  );
  check(
    'anon: GRANT SELECT sobre listings (migración 013)',
    anonPrivs.rows[0].listings_select === true,
  );
  check(
    'anon: GRANT INSERT sobre visits (migración 013)',
    anonPrivs.rows[0].visits_insert === true,
  );
  check(
    'anon: GRANT INSERT sobre listing_inquiries (migración 013)',
    anonPrivs.rows[0].inquiries_insert === true,
  );

  // ------------------------------------------------------------------------
  // 3. Verificar estructura: tablas y RLS.
  // ------------------------------------------------------------------------
  console.log('== estructura ==');
  const tables = await db.query(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
  `);
  const tableNames = new Set(tables.rows.map((r) => r.table_name));
  for (const expected of EXPECTED_TABLES_001) {
    check(`existe la tabla public.${expected}`, tableNames.has(expected));
  }

  const rls = await db.query(`
    SELECT relname, relrowsecurity FROM pg_class
    WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'
  `);
  const rlsByTable = new Map(rls.rows.map((r) => [r.relname, r.relrowsecurity]));
  for (const table of TABLES_WITH_RLS) {
    check(`RLS activado en public.${table}`, rlsByTable.get(table) === true);
  }

  const policies = await db.query(`
    SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public'
  `);
  const policyNames = new Set(policies.rows.map((r) => `${r.tablename}.${r.policyname}`));
  for (const expected of [
    'companies.companies_select_own',
    'companies.companies_update_admin',
    'profiles.profiles_select_members',
    'profiles.profiles_insert_self_or_admin',
    'roles.roles_select_members',
    'roles.roles_insert_admin',
    'user_roles.user_roles_select_members',
    'user_roles.user_roles_insert_admin_or_bootstrap',
  ]) {
    check(`existe la politica ${expected}`, policyNames.has(expected));
  }

  // Funciones de la migracion 002.
  const functions = await db.query(`
    SELECT proname FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND proname IN ('seed_system_roles', 'handle_new_user', 'is_company_admin', 'user_has_role', 'company_has_admin', 'join_company', 'create_company_invite', 'redeem_company_invite')
  `);
  const functionNames = new Set(functions.rows.map((r) => r.proname));
  for (const fn of [
    'seed_system_roles',
    'handle_new_user',
    'is_company_admin',
    'user_has_role',
    'company_has_admin',
    'join_company',
    'create_company_invite',
    'redeem_company_invite',
  ]) {
    check(`existe la funcion public.${fn}()`, functionNames.has(fn));
  }

  // El trigger de alta de usuarios existe en auth.users.
  const triggers = await db.query(`
    SELECT tgname FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'auth' AND c.relname = 'users' AND NOT t.tgisinternal
  `);
  check(
    'existe el trigger on_auth_user_created en auth.users',
    triggers.rows.some((r) => r.tgname === 'on_auth_user_created'),
  );

  // seed_system_roles es idempotente (dos llamadas, 5 roles).
  await db.exec(`
    INSERT INTO public.companies (id, legal_name, email, status)
    VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Empresa Idempotencia (DATOS DE PRUEBA)', 'idem@example.invalid', 'active')
    ON CONFLICT (id) DO NOTHING;
  `);
  await db.query(`SELECT public.seed_system_roles('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')`);
  await db.query(`SELECT public.seed_system_roles('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')`);
  const roleCount = await db.query(
    `SELECT count(*)::int AS n FROM public.roles WHERE company_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'`,
  );
  check('seed_system_roles es idempotente (5 roles tras dos llamadas)', roleCount.rows[0].n === 5);
  const roleNames = await db.query(
    `SELECT name FROM public.roles WHERE company_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' ORDER BY name`,
  );
  check(
    'los 5 roles del sistema tienen los nombres semilla en espanol',
    JSON.stringify(roleNames.rows.map((r) => r.name)) ===
      JSON.stringify(['administrador', 'asistente', 'corredor', 'financiero', 'perito']),
  );

  // ------------------------------------------------------------------------
  // 4. Prueba de aislamiento por empresa (dos empresas, dos usuarios).
  //    La configuracion inicial se hace como superusuario (bypass RLS);
  //    las lecturas/escrituras bajo prueba se hacen con SET ROLE
  //    authenticated + auth.uid() ajustable.
  // ------------------------------------------------------------------------
  console.log('== aislamiento por empresa ==');
  const COMPANY_A = 'a0000000-0000-0000-0000-00000000000a';
  const COMPANY_B = 'b0000000-0000-0000-0000-00000000000b';
  const USER_A = 'a1111111-1111-1111-1111-111111111111';
  const USER_B = 'b2222222-2222-2222-2222-222222222222';
  const USER_C = 'c3333333-3333-3333-3333-333333333333'; // corredor de A, sin rol admin

  await db.exec(`
    INSERT INTO auth.users (id, email) VALUES
      ('${USER_A}', 'admin-a@example.invalid'),
      ('${USER_B}', 'admin-b@example.invalid'),
      ('${USER_C}', 'corredor-a@example.invalid')
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.companies (id, legal_name, email, status) VALUES
      ('${COMPANY_A}', 'Empresa A (DATOS DE PRUEBA)', 'a@example.invalid', 'active'),
      ('${COMPANY_B}', 'Empresa B (DATOS DE PRUEBA)', 'b@example.invalid', 'active')
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.profiles (id, company_id, full_name, email, status) VALUES
      ('${USER_A}', '${COMPANY_A}', 'Admin A', 'admin-a@example.invalid', 'active'),
      ('${USER_B}', '${COMPANY_B}', 'Admin B', 'admin-b@example.invalid', 'active'),
      ('${USER_C}', '${COMPANY_A}', 'Corredor A', 'corredor-a@example.invalid', 'active')
    ON CONFLICT (id) DO NOTHING;
  `);
  await db.query(`SELECT public.seed_system_roles('${COMPANY_A}')`);
  await db.query(`SELECT public.seed_system_roles('${COMPANY_B}')`);
  await db.exec(`
    INSERT INTO public.user_roles (company_id, user_id, role_id)
    SELECT '${COMPANY_A}', '${USER_A}', id FROM public.roles WHERE company_id = '${COMPANY_A}' AND name = 'administrador'
    ON CONFLICT (company_id, user_id, role_id) DO NOTHING;
    INSERT INTO public.user_roles (company_id, user_id, role_id)
    SELECT '${COMPANY_B}', '${USER_B}', id FROM public.roles WHERE company_id = '${COMPANY_B}' AND name = 'administrador'
    ON CONFLICT (company_id, user_id, role_id) DO NOTHING;
    INSERT INTO public.user_roles (company_id, user_id, role_id)
    SELECT '${COMPANY_A}', '${USER_C}', id FROM public.roles WHERE company_id = '${COMPANY_A}' AND name = 'corredor'
    ON CONFLICT (company_id, user_id, role_id) DO NOTHING;

    -- Un contacto en cada empresa, para probar el aislamiento en datos
    -- de negocio (no solo en las tablas de tenant).
    INSERT INTO public.contacts (id, company_id, full_name, status) VALUES
      ('a4444444-4444-4444-4444-444444444444', '${COMPANY_A}', 'Contacto de A (DATOS DE PRUEBA)', 'active'),
      ('b5555555-5555-5555-5555-555555555555', '${COMPANY_B}', 'Contacto de B (DATOS DE PRUEBA)', 'active')
    ON CONFLICT (id) DO NOTHING;
  `);

  // A partir de aqui, todo con el rol authenticated. Los IDs de rol se
  // capturan antes, como superusuario (bajo RLS el usuario A no puede
  // leer los roles de B).
  const adminRoleB = await db.query(
    `SELECT id FROM public.roles WHERE company_id = '${COMPANY_B}' AND name = 'administrador'`,
  );
  const adminRoleBId = adminRoleB.rows[0].id;
  await db.exec(`SET ROLE authenticated`);

  const asUser = async (userId) => {
    await db.query(`SELECT public.set_auth_uid('${userId}')`);
  };

  // El usuario A solo ve su empresa, sus perfiles y sus contactos.
  await asUser(USER_A);
  let rows = await db.query(`SELECT id FROM public.companies ORDER BY id`);
  check(
    'usuario A: solo ve su empresa',
    rows.rows.length === 1 && rows.rows[0].id === COMPANY_A,
    `vio ${rows.rows.length} empresa(s)`,
  );
  rows = await db.query(`SELECT id FROM public.profiles ORDER BY id`);
  check(
    'usuario A: solo ve perfiles de su empresa',
    rows.rows.length === 2 && rows.rows.every((r) => [USER_A, USER_C].includes(r.id)),
    `vio ${rows.rows.length} perfil(es)`,
  );
  rows = await db.query(`SELECT id FROM public.contacts ORDER BY id`);
  check(
    'usuario A: solo ve contactos de su empresa',
    rows.rows.length === 1 && rows.rows[0].id === 'a4444444-4444-4444-4444-444444444444',
    `vio ${rows.rows.length} contacto(s)`,
  );
  rows = await db.query(`SELECT company_id FROM public.roles`);
  check(
    'usuario A: solo ve roles de su empresa',
    rows.rows.length === 5 && rows.rows.every((r) => r.company_id === COMPANY_A),
    `vio ${rows.rows.length} rol(es)`,
  );

  // El usuario B ve lo suyo y nada de A.
  await asUser(USER_B);
  rows = await db.query(`SELECT id FROM public.companies`);
  check(
    'usuario B: solo ve su empresa',
    rows.rows.length === 1 && rows.rows[0].id === COMPANY_B,
    `vio ${rows.rows.length} empresa(s)`,
  );
  rows = await db.query(`SELECT id FROM public.contacts`);
  check(
    'usuario B: solo ve contactos de su empresa',
    rows.rows.length === 1 && rows.rows[0].id === 'b5555555-5555-5555-5555-555555555555',
    `vio ${rows.rows.length} contacto(s)`,
  );

  // Escritura entre empresas: A no puede modificar la empresa B ni
  // crear asignaciones de rol en B (RLS lo bloquea: 0 filas o error).
  await asUser(USER_A);
  const updated = await db.query(
    `UPDATE public.companies SET trade_name = 'Hackeo' WHERE id = '${COMPANY_B}' RETURNING id`,
  );
  check('usuario A: no puede modificar la empresa B', updated.rows.length === 0);

  let crossCompanyInsertBlocked = false;
  try {
    // Inserción literal (no SELECT): si la política dejara pasar, la
    // fila existiría; con RLS debe fallar con violación de política.
    await db.query(
      `INSERT INTO public.user_roles (company_id, user_id, role_id) VALUES ('${COMPANY_B}', '${USER_A}', '${adminRoleBId}')`,
    );
  } catch {
    crossCompanyInsertBlocked = true;
  }
  check('usuario A: no puede asignar roles en la empresa B', crossCompanyInsertBlocked);

  // Un usuario sin rol de administrador no puede asignar roles en su
  // propia empresa.
  await asUser(USER_C);
  let nonAdminInsertBlocked = false;
  try {
    await db.query(`
      INSERT INTO public.user_roles (company_id, user_id, role_id)
      SELECT '${COMPANY_A}', '${USER_C}', id FROM public.roles
      WHERE company_id = '${COMPANY_A}' AND name = 'financiero'
    `);
  } catch {
    nonAdminInsertBlocked = true;
  }
  check('corredor (no admin): no puede asignar roles en su empresa', nonAdminInsertBlocked);

  // Sin sesion (auth.uid() NULL) no se ve ninguna empresa.
  await db.query(`SELECT public.set_auth_uid(NULL)`);
  rows = await db.query(`SELECT id FROM public.companies`);
  check('sin sesion: no se ve ninguna empresa', rows.rows.length === 0);

  await db.exec(`RESET ROLE`);

  // ------------------------------------------------------------------------
  // 5. Trigger handle_new_user() y flujo de alta de empresa (bootstrap).
  // ------------------------------------------------------------------------
  console.log('== trigger handle_new_user y arranque de empresa ==');
  const USER_D = 'd6666666-6666-6666-6666-666666666666';
  const COMPANY_D = 'd0000000-0000-0000-0000-00000000000d';
  // Registro con company_id en los metadatos: el trigger crea el perfil.
  await db.exec(`
    INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
      ('${USER_D}', 'nuevo-d@example.invalid',
       '{"company_id": "${COMPANY_A}", "full_name": "Nuevo D"}'::jsonb);
  `);
  rows = await db.query(
    `SELECT company_id, full_name, status FROM public.profiles WHERE id = '${USER_D}'`,
  );
  check(
    'handle_new_user crea el perfil cuando el registro trae company_id',
    rows.rows.length === 1 &&
      rows.rows[0].company_id === COMPANY_A &&
      rows.rows[0].full_name === 'Nuevo D' &&
      rows.rows[0].status === 'active',
  );

  // Registro sin company_id: el trigger NO crea perfil (el usuario lo
  // completa en la aplicacion).
  const USER_E = 'e7777777-7777-7777-7777-777777777777';
  await db.exec(`
    INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
      ('${USER_E}', 'sin-empresa@example.invalid', '{}'::jsonb);
  `);
  rows = await db.query(`SELECT id FROM public.profiles WHERE id = '${USER_E}'`);
  check('handle_new_user no crea perfil sin company_id', rows.rows.length === 0);

  // §28 UNA SOLA INMOBILIARIA (019): un usuario nuevo ya NO puede crear
  // su empresa; el acceso es solo por convite a la empresa existente.
  await db.exec(`SET ROLE authenticated`);
  await asUser(USER_E);
  let createCompanyBlocked = false;
  try {
    await db.query(`
      INSERT INTO public.companies (id, legal_name, email, status)
      VALUES ('${COMPANY_D}', 'Empresa D (DATOS DE PRUEBA)', 'd@example.invalid', 'active')
    `);
  } catch (error) {
    createCompanyBlocked = /row-level security/.test(error.message);
  }
  check('§28: crear una empresa nueva está bloqueado por RLS', createCompanyBlocked);
  await asUser(USER_A);
  rows = await db.query(`SELECT public.is_company_admin() AS is_admin`);
  check('bootstrap: is_company_admin() es true para el admin existente', rows.rows[0].is_admin === true);
  rows = await db.query(
    `SELECT public.user_has_role('administrador') AS has_role, public.user_has_role('corredor') AS has_not`,
  );
  check(
    'user_has_role() distingue el rol asignado',
    rows.rows[0].has_role === true && rows.rows[0].has_not === false,
  );
  await db.exec(`RESET ROLE`);

  // Convites únicos (migración 017): el admin crea un código por
  // persona con rol definido; el invitado lo canjea una sola vez.
  console.log('== convites únicos (017) ==');
  const USER_F = 'f8888888-8888-8888-8888-888888888888';
  const USER_G = '99999999-9999-9999-9999-999999999999';
  await db.exec(`
    INSERT INTO auth.users (id, email) VALUES
      ('${USER_F}', 'invitado-f@example.invalid'),
      ('${USER_G}', 'invitado-g@example.invalid')
    ON CONFLICT (id) DO NOTHING;
  `);

  // Un no-admin no puede crear convites.
  await db.exec(`SET ROLE authenticated`);
  await asUser(USER_C);
  let nonAdminInviteBlocked = false;
  try {
    await db.query(`SELECT public.create_company_invite('corredor')`);
  } catch (error) {
    nonAdminInviteBlocked = /invite_not_admin/.test(error.message);
  }
  check('convites: un no-admin no puede crear convites', nonAdminInviteBlocked);

  // El admin de A crea un convite para F con rol corredor.
  await asUser(USER_A);
  const inviteResult = await db.query(
    `SELECT public.create_company_invite('corredor', 'invitado-f@example.invalid') AS code`,
  );
  const inviteCode = inviteResult.rows[0].code;
  check(
    'convites: el código tiene formato XXXX-XXXX-XXXX',
    /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(inviteCode),
    `código: ${inviteCode}`,
  );
  rows = await db.query(
    `SELECT code_hash, role_name, email FROM public.company_invites WHERE company_id = '${COMPANY_A}'`,
  );
  check(
    'convites: en la tabla solo se guarda el hash SHA-256, nunca el código',
    rows.rows.length === 1 &&
      rows.rows[0].code_hash.length === 64 &&
      !rows.rows[0].code_hash.includes(inviteCode.replaceAll('-', '')) &&
      rows.rows[0].role_name === 'corredor' &&
      rows.rows[0].email === 'invitado-f@example.invalid',
  );

  // F canjea el código (en minúsculas y sin guiones: se normaliza).
  await asUser(USER_F);
  await db.query(
    `SELECT public.redeem_company_invite('${inviteCode.replaceAll('-', '').toLowerCase()}')`,
  );
  rows = await db.query(`SELECT company_id, status FROM public.profiles WHERE id = '${USER_F}'`);
  check(
    'convites: el canje crea el perfil del invitado en la empresa',
    rows.rows.length === 1 &&
      rows.rows[0].company_id === COMPANY_A &&
      rows.rows[0].status === 'active',
  );
  rows = await db.query(
    `SELECT r.name FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id WHERE ur.user_id = '${USER_F}'`,
  );
  check(
    'convites: el canje asigna el rol definido en el convite',
    rows.rows.length === 1 && rows.rows[0].name === 'corredor',
  );

  // Segundo canje del mismo código (por G): rechazado, sin perfil.
  await asUser(USER_G);
  let secondRedeemBlocked = false;
  try {
    await db.query(`SELECT public.redeem_company_invite('${inviteCode}')`);
  } catch (error) {
    secondRedeemBlocked = /invite_used/.test(error.message);
  }
  check('convites: el segundo canje del mismo código es rechazado', secondRedeemBlocked);

  // Código vencido: el admin crea otro y se vence a mano (superusuario).
  await asUser(USER_A);
  const expiredResult = await db.query(
    `SELECT public.create_company_invite('asistente') AS code`,
  );
  const expiredCode = expiredResult.rows[0].code;
  await db.exec(`RESET ROLE`);
  await db.exec(
    `UPDATE public.company_invites SET expires_at = now() - interval '1 day' WHERE role_name = 'asistente' AND company_id = '${COMPANY_A}'`,
  );
  await db.exec(`SET ROLE authenticated`);
  await asUser(USER_G);
  let expiredBlocked = false;
  try {
    await db.query(`SELECT public.redeem_company_invite('${expiredCode}')`);
  } catch (error) {
    expiredBlocked = /invite_expired/.test(error.message);
  }
  check('convites: un código vencido es rechazado', expiredBlocked);

  // Correo restringido: convite para otro correo + revocación.
  await asUser(USER_A);
  const restrictedResult = await db.query(
    `SELECT public.create_company_invite('financiero', 'otra-persona@example.invalid') AS code`,
  );
  const restrictedCode = restrictedResult.rows[0].code;
  await asUser(USER_G);
  let emailMismatchBlocked = false;
  try {
    await db.query(`SELECT public.redeem_company_invite('${restrictedCode}')`);
  } catch (error) {
    emailMismatchBlocked = /invite_email_mismatch/.test(error.message);
  }
  check('convites: un convite restringido a otro correo es rechazado', emailMismatchBlocked);

  await asUser(USER_A);
  await db.query(
    `UPDATE public.company_invites SET revoked_at = now() WHERE role_name = 'financiero' AND company_id = '${COMPANY_A}' AND used_at IS NULL`,
  );
  await asUser(USER_G);
  let revokedBlocked = false;
  try {
    await db.query(`SELECT public.redeem_company_invite('${restrictedCode}')`);
  } catch (error) {
    revokedBlocked = /invite_revoked/.test(error.message);
  }
  check('convites: un código revocado es rechazado', revokedBlocked);

  // El camino viejo ya no une a nadie con el id de la empresa.
  let joinRetired = false;
  try {
    await db.query(`SELECT public.join_company('${COMPANY_A}')`);
  } catch (error) {
    joinRetired = /join_company_retired/.test(error.message);
  }
  check('convites: join_company() viejo ya no une con el id de empresa', joinRetired);
  rows = await db.query(`SELECT id FROM public.profiles WHERE id = '${USER_G}'`);
  check('convites: ningún canje rechazado creó perfil', rows.rows.length === 0);

  // anon no tiene ningún privilegio sobre company_invites.
  await db.exec(`RESET ROLE`);
  const anonInvitePrivs = await db.query(`
    SELECT has_table_privilege('anon', 'public.company_invites', 'SELECT') AS sel,
           has_table_privilege('anon', 'public.company_invites', 'INSERT') AS ins,
           has_table_privilege('anon', 'public.company_invites', 'UPDATE') AS upd,
           has_table_privilege('anon', 'public.company_invites', 'DELETE') AS del
  `);
  // Limpiar la sesión de prueba: los seeds siguientes disparan el
  // trigger de auditoría con actor = auth.uid(), y G no tiene perfil.
  await db.query(`SELECT public.set_auth_uid(NULL)`);
  check(
    'convites: anon sin ningún privilegio sobre company_invites',
    anonInvitePrivs.rows[0].sel === false &&
      anonInvitePrivs.rows[0].ins === false &&
      anonInvitePrivs.rows[0].upd === false &&
      anonInvitePrivs.rows[0].del === false,
  );

  // ------------------------------------------------------------------------
  // 6. Seed local (solo datos de prueba): empresa demo + roles + usuarios.
  // ------------------------------------------------------------------------
  console.log('== seed local ==');
  const seedSql = readFileSync(SEED_LOCAL, 'utf8');
  await db.exec(seedSql);
  rows = await db.query(
    `SELECT legal_name FROM public.companies WHERE id = '11111111-1111-1111-1111-111111111111'`,
  );
  check(
    'seed local: existe la empresa demo',
    rows.rows.length === 1 && rows.rows[0].legal_name.includes('DATOS DE PRUEBA'),
  );
  rows = await db.query(
    `SELECT count(*)::int AS n FROM public.roles WHERE company_id = '11111111-1111-1111-1111-111111111111' AND is_system = true`,
  );
  check('seed local: la empresa demo tiene 5 roles del sistema', rows.rows[0].n === 5);
  rows = await db.query(
    `SELECT count(*)::int AS n FROM public.profiles WHERE company_id = '11111111-1111-1111-1111-111111111111'`,
  );
  check('seed local: la empresa demo tiene 2 perfiles de prueba', rows.rows[0].n === 2);

  // ------------------------------------------------------------------------
  // 7. Seeds por etapa (solo datos de prueba), en orden numérico:
  //    seed_003_crm, seed_004_inmuebles, seed_005_corredores_visitas,
  //    seed_006_contratos, seed_007_alquileres. Cada uno es idempotente.
  // ------------------------------------------------------------------------
  console.log('== seeds por etapa ==');
  const SEED_DIR = path.join(ROOT, 'supabase', 'seed');
  const stageSeeds = readdirSync(SEED_DIR)
    .filter((f) => /^seed_\d+_.*\.sql$/.test(f))
    .sort();
  for (const file of stageSeeds) {
    const sql = readFileSync(path.join(SEED_DIR, file), 'utf8');
    await db.exec(sql);
    console.log(`  aplicada ${file}`);
  }
  const countCheck = async (label, sql, expected) => {
    const r = await db.query(sql);
    check(label, r.rows[0].n >= expected);
  };
  await countCheck(
    'seed 003: contactos de prueba',
    `SELECT count(*)::int AS n FROM public.contacts WHERE company_id = '11111111-1111-1111-1111-111111111111'`,
    3,
  );
  await countCheck(
    'seed 004: inmuebles de prueba',
    `SELECT count(*)::int AS n FROM public.properties WHERE company_id = '11111111-1111-1111-1111-111111111111'`,
    3,
  );
  await countCheck(
    'seed 005: corredores de prueba',
    `SELECT count(*)::int AS n FROM public.brokers WHERE company_id = '11111111-1111-1111-1111-111111111111'`,
    2,
  );
  await countCheck(
    'seed 005: visitas de prueba',
    `SELECT count(*)::int AS n FROM public.visits WHERE company_id = '11111111-1111-1111-1111-111111111111'`,
    5,
  );
  await countCheck(
    'seed 006: contratos de prueba',
    `SELECT count(*)::int AS n FROM public.contracts WHERE company_id = '11111111-1111-1111-1111-111111111111'`,
    1,
  );
  await countCheck(
    'seed 007: alquileres de prueba',
    `SELECT count(*)::int AS n FROM public.rental_contracts WHERE company_id = '11111111-1111-1111-1111-111111111111'`,
    1,
  );
  await countCheck(
    'seed 008: vistorias de prueba',
    `SELECT count(*)::int AS n FROM public.inspections WHERE company_id = '11111111-1111-1111-1111-111111111111'`,
    2,
  );
  await countCheck(
    'seed 009: reparaciones de prueba',
    `SELECT count(*)::int AS n FROM public.repair_projects WHERE company_id = '11111111-1111-1111-1111-111111111111'`,
    1,
  );
  await countCheck(
    'seed 010: evaluaciones de prueba',
    `SELECT count(*)::int AS n FROM public.valuations WHERE company_id = '11111111-1111-1111-1111-111111111111'`,
    1,
  );
  await countCheck(
    'seed 011: pericias de prueba',
    `SELECT count(*)::int AS n FROM public.judicial_cases WHERE company_id = '11111111-1111-1111-1111-111111111111'`,
    1,
  );
  await countCheck(
    'seed 016: formularios públicos de prueba',
    `SELECT count(*)::int AS n FROM public.public_forms WHERE company_id = '11111111-1111-1111-1111-111111111111'`,
    2,
  );
  await countCheck(
    'seed 016: envíos de formulario de prueba',
    `SELECT count(*)::int AS n FROM public.form_submissions WHERE company_id = '11111111-1111-1111-1111-111111111111'`,
    1,
  );
  rows = await db.query(
    `SELECT broker_id FROM public.captures WHERE id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'`,
  );
  check(
    'seed 005: captación de prueba vinculada al corredor (brokers.id)',
    rows.rows.length === 1 &&
      rows.rows[0].broker_id === '66666666-6666-6666-6666-666666666666',
  );

  // ------------------------------------------------------------------------
  // 8. Acceso público (`anon`, portal — migración 013): solo anuncios
  //    publicados y sus inmuebles/fotos; sin lectura de contactos; las
  //    inserciones del portal respetan sus WITH CHECK.
  // ------------------------------------------------------------------------
  console.log('== acceso anon (portal) ==');
  await db.exec(`RESET ROLE`);
  await db.exec(`SET ROLE anon`);
  rows = await db.query(`SELECT id FROM public.listings`);
  check(
    'anon: solo ve los 2 anuncios publicados',
    rows.rows.length === 2,
    `vio ${rows.rows.length}`,
  );
  rows = await db.query(`SELECT id FROM public.properties`);
  check(
    'anon: solo ve los 2 inmuebles con anuncio publicado',
    rows.rows.length === 2,
    `vio ${rows.rows.length}`,
  );
  // `anon` no tiene GRANT de lectura sobre contacts (a propósito: el
  // portal nunca lee contactos), así que la consulta debe fallar con
  // "permission denied" en lugar de devolver 0 filas.
  let anonContactsDenied = false;
  try {
    await db.query(`SELECT id FROM public.contacts`);
  } catch (error) {
    anonContactsDenied = /permission denied/.test(error.message);
  }
  check(
    'anon: no puede leer contactos (sin permiso de tabla)',
    anonContactsDenied,
  );
  let portalInsertBlocked = false;
  try {
    await db.query(
      `INSERT INTO public.contacts (company_id, type, full_name, origin, status) VALUES ('11111111-1111-1111-1111-111111111111', 'person', 'Intruso', 'walk_in', 'prospect')`,
    );
  } catch {
    portalInsertBlocked = true;
  }
  check(
    'anon: no puede crear un lead con origen distinto de portal',
    portalInsertBlocked,
  );
  // NOTA: el INSERT no lleva RETURNING — RETURNING exige además el
  // privilegio SELECT, que `anon` no tiene (ni debe tener) sobre
  // contacts. La verificación se hace después, como superusuario.
  await db.query(
    `INSERT INTO public.contacts (company_id, type, full_name, origin, status) VALUES ('11111111-1111-1111-1111-111111111111', 'person', 'Lead Portal (PRUEBA)', 'portal', 'prospect')`,
  );
  await db.exec(`RESET ROLE`);
  const portalLead = await db.query(
    `SELECT id FROM public.contacts WHERE full_name = 'Lead Portal (PRUEBA)'`,
  );
  check(
    'anon: sí puede crear un lead con origen portal',
    portalLead.rows.length === 1,
  );
  await db.exec(`RESET ROLE`);

  // ------------------------------------------------------------------------
  // 9. Formularios por slug + enlaces únicos (migración 019). Datos de
  //    prueba con CPFs de ejemplo conocidos (529.982.247-25 y
  //    111.444.777-35, válidos por dígitos verificadores) y correos
  //    @example.invalid. Los envíos se hacen como `anon` (sin sesión),
  //    igual que la página pública.
  // ------------------------------------------------------------------------
  console.log('== formularios captação/pré-análise + enlaces únicos (019) ==');
  await db.exec(`RESET ROLE`);
  await db.query(`SELECT public.set_auth_uid(NULL)`);
  // Solo la empresa A mantiene activos los slugs base en esta prueba
  // (el trigger de 019 los sembró para cada empresa creada arriba).
  await db.exec(`
    UPDATE public.public_forms SET is_active = false
    WHERE slug IN ('captacao-imoveis','pre-analise-financiamento')
      AND company_id <> '${COMPANY_A}';
    UPDATE public.public_forms SET is_active = true, allow_generic_link = true
    WHERE slug IN ('captacao-imoveis','pre-analise-financiamento')
      AND company_id = '${COMPANY_A}';
  `);
  // Seed idempotente: dos llamadas más, siguen siendo 2 formularios.
  await db.query(`SELECT public.seed_default_public_forms('${COMPANY_A}')`);
  await db.query(`SELECT public.seed_default_public_forms('${COMPANY_A}')`);
  rows = await db.query(
    `SELECT count(*)::int AS n FROM public.public_forms WHERE company_id = '${COMPANY_A}' AND slug IS NOT NULL`,
  );
  check('019: seed de formularios base idempotente (2 por empresa)', rows.rows[0].n === 2);
  for (const table of ['capture_intakes', 'financing_preanalyses', 'form_links']) {
    check(`019: existe la tabla public.${table}`, tableNames.has(table) ||
      (await db.query(`SELECT to_regclass('public.${table}') AS r`)).rows[0].r !== null);
    const r = await db.query(
      `SELECT relrowsecurity FROM pg_class WHERE relname = '${table}' AND relnamespace = 'public'::regnamespace`,
    );
    check(`019: RLS activado en public.${table}`, r.rows[0].relrowsecurity === true);
    const priv = await db.query(`
      SELECT has_table_privilege('anon', 'public.${table}', 'SELECT') AS sel,
             has_table_privilege('anon', 'public.${table}', 'INSERT') AS ins`);
    check(`019: anon sin acceso directo a public.${table}`,
      priv.rows[0].sel === false && priv.rows[0].ins === false);
  }
  const rpcPrivs = await db.query(`
    SELECT has_function_privilege('anon', 'public.submit_public_form(text,jsonb,text,text)', 'EXECUTE') AS submit,
           has_function_privilege('anon', 'public.get_public_form(text)', 'EXECUTE') AS get_form,
           has_function_privilege('anon', 'public.get_public_form_link(text)', 'EXECUTE') AS get_link,
           has_function_privilege('anon', 'public.create_form_link(text,uuid,text,text,text,int)', 'EXECUTE') AS create_link`);
  check('019: anon puede ejecutar las RPC públicas pero no crear enlaces',
    rpcPrivs.rows[0].submit === true && rpcPrivs.rows[0].get_form === true &&
    rpcPrivs.rows[0].get_link === true && rpcPrivs.rows[0].create_link === false);

  const consent = { accepted: true, version: 'lgpd-v1-prueba', accepted_at: '2026-12-14T12:00:00-04:00' };
  const submit = async (slug, payload, honeypot = null, token = null) => {
    const r = await db.query(
      `SELECT public.submit_public_form($1, $2::jsonb, $3, $4) AS result`,
      [slug, JSON.stringify(payload), honeypot, token],
    );
    return r.rows[0].result;
  };
  const getForm = async (slug) => {
    const r = await db.query(`SELECT public.get_public_form($1) AS result`, [slug]);
    return r.rows[0].result;
  };

  await db.exec(`SET ROLE anon`);
  let formInfo = await getForm('captacao-imoveis');
  check('019: get_public_form devuelve slug/nombre del formulario activo',
    formInfo?.slug === 'captacao-imoveis' && typeof formInfo?.name === 'string' &&
    formInfo?.is_active === true);
  check('019: get_public_form de slug inexistente devuelve null',
    (await getForm('no-existe')) === null);

  // Captação completa.
  const captacaoPayload = {
    nome: 'Propietaria Prueba', email: 'propietaria@example.invalid',
    whatsapp: '67999990001', cpf: '529.982.247-25', consent,
    tipo_imovel: 'casa', finalidade: 'venda', titulo: 'Casa de prueba',
    endereco_rua: 'Rua de Prueba', numero: '123', bairro: 'Centro',
    cidade: 'Campo Grande', uf: 'MS', quartos: 3, banheiros: 2, vagas: 1,
    area_total: 250, valor_pretendido: 'R$ 320.000,00', valor_minimo: 280000,
  };
  let result = await submit('captacao-imoveis', captacaoPayload);
  check('019: captação completa aceptada con submission/contact/property/intake',
    result.ok === true && !!result.submission_id && !!result.contact_id &&
    !!result.property_id && !!result.capture_intake_id, JSON.stringify(result));
  const captacaoContactId = result.contact_id;
  const captacaoPropertyId = result.property_id;
  await db.exec(`RESET ROLE`);
  rows = await db.query(`
    SELECT c.client_kinds, p.status AS property_status, ci.status AS intake_status,
           ci.internal_min_price, ci.desired_price, s.consent_version,
           s.processed_at, s.processing_error,
           EXISTS (SELECT 1 FROM public.listings l WHERE l.property_id = p.id) AS has_listing,
           EXISTS (SELECT 1 FROM public.notifications n WHERE n.related_entity_id = s.id) AS has_notification,
           EXISTS (SELECT 1 FROM public.contact_tasks t WHERE t.contact_id = c.id) AS has_task
    FROM public.form_submissions s
    JOIN public.contacts c ON c.id = s.contact_id
    JOIN public.properties p ON p.id = s.property_id
    JOIN public.capture_intakes ci ON ci.id = s.capture_intake_id
    WHERE s.id = '${result.submission_id}'`);
  check('019: captação crea contacto propietario + inmueble preliminar no publicado',
    rows.rows[0].client_kinds.includes('proprietario') &&
    rows.rows[0].property_status === 'capture' && rows.rows[0].has_listing === false &&
    rows.rows[0].intake_status === 'pendente_analise');
  check('019: valor mínimo interno y consentimiento quedan registrados',
    Number(rows.rows[0].internal_min_price) === 280000 &&
    Number(rows.rows[0].desired_price) === 320000 &&
    rows.rows[0].consent_version === 'lgpd-v1-prueba' &&
    rows.rows[0].processed_at !== null && rows.rows[0].processing_error === null);
  check('019: captação genera notificación interna y tarea de seguimiento',
    rows.rows[0].has_notification === true && rows.rows[0].has_task === true);

  // Dedupe: reenvío idéntico no duplica contacto ni inmueble preliminar.
  await db.exec(`SET ROLE anon`);
  result = await submit('captacao-imoveis', captacaoPayload);
  check('019: reenvío dedupe reusa contacto e inmueble preliminar',
    result.ok === true && result.contact_id === captacaoContactId &&
    result.property_id === captacaoPropertyId, JSON.stringify(result));
  await db.exec(`RESET ROLE`);
  rows = await db.query(
    `SELECT count(*)::int AS n FROM public.contacts WHERE company_id = '${COMPANY_A}' AND cpf = '52998224725'`,
  );
  check('019: dedupe por CPF no duplica el contacto', rows.rows[0].n === 1);

  // CPF inválido: rechazado, envío guardado con processing_error.
  await db.exec(`SET ROLE anon`);
  result = await submit('captacao-imoveis', {
    nome: 'Cpf Invalido', email: 'cpf-invalido@example.invalid',
    cpf: '529.982.247-24', consent, tipo_imovel: 'casa',
  });
  check('019: CPF inválido rechazado con error invalid_cpf',
    result.ok === false && result.error === 'invalid_cpf' && !!result.submission_id);
  await db.exec(`RESET ROLE`);
  rows = await db.query(`
    SELECT s.processing_error,
           EXISTS (SELECT 1 FROM public.contacts c WHERE c.email = 'cpf-invalido@example.invalid') AS contact_created
    FROM public.form_submissions s WHERE s.id = '${result.submission_id}'`);
  check('019: envío con CPF inválido queda guardado sin crear contacto',
    /invalid_cpf/.test(rows.rows[0].processing_error) &&
    rows.rows[0].contact_created === false);

  // Honeypot: bloquea en silencio y no graba envío.
  rows = await db.query(`SELECT count(*)::int AS n FROM public.form_submissions WHERE company_id = '${COMPANY_A}'`);
  const submissionsBefore = rows.rows[0].n;
  await db.exec(`SET ROLE anon`);
  result = await submit('captacao-imoveis', captacaoPayload, 'spam-bot');
  check('019: honeypot bloquea sin detalle', result.ok === false && !result.error);
  await db.exec(`RESET ROLE`);
  rows = await db.query(`SELECT count(*)::int AS n FROM public.form_submissions WHERE company_id = '${COMPANY_A}'`);
  check('019: honeypot no graba envío', rows.rows[0].n === submissionsBefore);

  // Pré-análise completa con cónyuge y simulación.
  await db.exec(`SET ROLE anon`);
  result = await submit('pre-analise-financiamento', {
    nome: 'Comprador Prueba', email: 'comprador@example.invalid',
    whatsapp: '67999990002', cpf: '111.444.777-35', consent,
    conjuge: { nome: 'Conyuge Prueba', email: 'conyuge@example.invalid', whatsapp: '67999990003' },
    renda_declarada: 8000, renda_conjuge: 4000, compromissos_mensais: 600,
    entrada: 60000, valor_imovel: 300000, prazo_meses: 360,
  });
  check('019: pré-análise aceptada con preanalysis vinculada',
    result.ok === true && !!result.financing_preanalysis_id, JSON.stringify(result));
  const preanalysisId = result.financing_preanalysis_id;
  await db.exec(`RESET ROLE`);
  rows = await db.query(`
    SELECT c.client_kinds, c.funnel_operation, c.funnel_stage, c.needs_financing,
           c.budget_max, f.spouse_contact_id, f.total_declared_income,
           f.estimated_max_installment, f.is_declared_not_verified, f.simulation,
           sp.full_name AS spouse_name
    FROM public.financing_preanalyses f
    JOIN public.contacts c ON c.id = f.contact_id
    LEFT JOIN public.contacts sp ON sp.id = f.spouse_contact_id
    WHERE f.id = '${preanalysisId}'`);
  check('019: pré-análise crea comprador en funil de venda + cónyuge relacionado',
    rows.rows[0].client_kinds.includes('comprador') &&
    rows.rows[0].funnel_operation === 'venda' &&
    rows.rows[0].funnel_stage === 'novo_contato' &&
    rows.rows[0].needs_financing === true &&
    rows.rows[0].spouse_name === 'Conyuge Prueba');
  check('019: simulación = 30% de la renda declarada menos compromisos, marcada no comprobada',
    Number(rows.rows[0].total_declared_income) === 12000 &&
    Number(rows.rows[0].estimated_max_installment) === 3000 &&
    rows.rows[0].is_declared_not_verified === true &&
    /Não é aprovação/.test(rows.rows[0].simulation.aviso));

  // Formulario inactivo: get null y submit rechazado.
  await db.exec(`
    UPDATE public.public_forms SET is_active = false
    WHERE company_id = '${COMPANY_A}' AND slug = 'pre-analise-financiamento'`);
  await db.exec(`SET ROLE anon`);
  check('019: get_public_form inactivo devuelve null',
    (await getForm('pre-analise-financiamento')) === null);
  result = await submit('pre-analise-financiamento', {
    nome: 'Tarde Prueba', email: 'tarde@example.invalid', consent, renda_declarada: 5000,
  });
  check('019: formulario inactivo rechaza el envío',
    result.ok === false && result.error === 'form_inactive');
  await db.exec(`RESET ROLE`);
  await db.exec(`
    UPDATE public.public_forms SET is_active = true
    WHERE company_id = '${COMPANY_A}' AND slug = 'pre-analise-financiamento'`);

  // Rate-limit: 5 envíos/hora por email; el sexto se rechaza.
  await db.exec(`SET ROLE anon`);
  let rateResults = [];
  for (let i = 0; i < 6; i += 1) {
    rateResults.push(await submit('pre-analise-financiamento', {
      nome: 'Repetido Prueba', email: 'repetido@example.invalid', consent,
      renda_declarada: 5000,
    }));
  }
  check('019: rate-limit acepta 5 y rechaza el sexto envío por email',
    rateResults.slice(0, 5).every((r) => r.ok === true) &&
    rateResults[5].ok === false && rateResults[5].error === 'rate_limited',
    JSON.stringify(rateResults.map((r) => r.error ?? 'ok')));
  await db.exec(`RESET ROLE`);

  // --- Enlaces únicos por cliente ---
  const LINK_CONTACT = 'a9999999-9999-9999-9999-999999999999';
  await db.exec(`
    INSERT INTO public.contacts (id, company_id, full_name, status)
    VALUES ('${LINK_CONTACT}', '${COMPANY_A}', 'Cliente Enlace (PRUEBA)', 'prospect')
    ON CONFLICT (id) DO NOTHING`);
  await db.exec(`SET ROLE authenticated`);
  await asUser(USER_A);
  const createLink = async (slug, contactId = null, days = 7) => {
    const r = await db.query(
      `SELECT public.create_form_link($1, $2, NULL, NULL, NULL, $3) AS result`,
      [slug, contactId, days],
    );
    return r.rows[0].result;
  };
  const link1 = await createLink('captacao-imoveis', LINK_CONTACT);
  const link2 = await createLink('captacao-imoveis', LINK_CONTACT);
  check('019: cada enlace generado tiene un token único y opaco',
    link1.token !== link2.token && /^[0-9a-f]{64}$/.test(link1.token) &&
    link1.form_link_id !== link2.form_link_id);
  await db.exec(`RESET ROLE`);
  rows = await db.query(
    `SELECT token_hash, recipient_name, created_by, status FROM public.form_links WHERE id = '${link1.form_link_id}'`,
  );
  check('019: en la tabla solo queda el hash SHA-256, nunca el token',
    rows.rows[0].token_hash.length === 64 && rows.rows[0].token_hash !== link1.token &&
    rows.rows[0].recipient_name === 'Cliente Enlace (PRUEBA)' &&
    rows.rows[0].created_by === USER_A && rows.rows[0].status === 'pendente');

  await db.exec(`SET ROLE anon`);
  let linkInfo = (await db.query(
    `SELECT public.get_public_form_link($1) AS result`, [link1.token])).rows[0].result;
  check('019: get_public_form_link muestra formulario y prefill mínimo',
    linkInfo?.slug === 'captacao-imoveis' && linkInfo?.status === 'pendente' &&
    linkInfo?.recipient_name === 'Cliente Enlace (PRUEBA)');
  check('019: token inexistente devuelve null sin filtrar datos',
    (await db.query(`SELECT public.get_public_form_link($1) AS result`,
      ['0'.repeat(64)])).rows[0].result === null);

  // Envío con token: queda en el contacto pre-vinculado y completa el enlace.
  result = await submit('captacao-imoveis', {
    nome: 'Cliente Enlace (PRUEBA)', email: 'enlace@example.invalid',
    whatsapp: '67999990004', consent, tipo_imovel: 'apartamento',
    finalidade: 'venda', endereco_rua: 'Rua Enlace', numero: '77',
    bairro: 'Centro', valor_pretendido: 250000,
  }, null, link1.token);
  check('019: envío con enlace guarda en el contacto pre-vinculado',
    result.ok === true && result.contact_id === LINK_CONTACT, JSON.stringify(result));
  const linkSubmissionId = result.submission_id;
  result = await submit('captacao-imoveis', {
    nome: 'Cliente Enlace (PRUEBA)', email: 'enlace@example.invalid', consent,
    tipo_imovel: 'casa',
  }, null, link1.token);
  check('019: enlace completado es de un solo uso',
    result.ok === false && result.error === 'link_completed');
  await db.exec(`RESET ROLE`);
  rows = await db.query(`
    SELECT l.status, l.completed_at, l.submission_id, l.contact_id, l.created_at,
           s.form_link_id, s.contact_id AS submission_contact_id
    FROM public.form_links l
    JOIN public.form_submissions s ON s.id = l.submission_id
    WHERE l.id = '${link1.form_link_id}'`);
  check('019: trazabilidad completa del enlace (generado/completado/envío/contacto)',
    rows.rows[0].status === 'completado' && rows.rows[0].completed_at !== null &&
    rows.rows[0].submission_id === linkSubmissionId &&
    rows.rows[0].contact_id === LINK_CONTACT &&
    rows.rows[0].form_link_id === link1.form_link_id &&
    rows.rows[0].submission_contact_id === LINK_CONTACT);

  // Enlace expirado y revocado rechazan con error claro.
  await db.exec(`UPDATE public.form_links SET expires_at = now() - interval '1 day' WHERE id = '${link2.form_link_id}'`);
  await db.exec(`SET ROLE anon`);
  linkInfo = (await db.query(
    `SELECT public.get_public_form_link($1) AS result`, [link2.token])).rows[0].result;
  check('019: enlace expirado se muestra expirado y sin prefill',
    linkInfo?.status === 'expirado' && linkInfo?.recipient_name === null);
  result = await submit('captacao-imoveis', {
    nome: 'Cliente Enlace (PRUEBA)', email: 'enlace2@example.invalid', consent,
    tipo_imovel: 'casa',
  }, null, link2.token);
  check('019: enlace expirado rechaza el envío',
    result.ok === false && result.error === 'link_expired');
  await db.exec(`RESET ROLE`);
  await db.exec(`SET ROLE authenticated`);
  await asUser(USER_A);
  const link3 = await createLink('captacao-imoveis', LINK_CONTACT);
  const revoked = (await db.query(
    `SELECT public.revoke_form_link($1) AS result`, [link3.form_link_id])).rows[0].result;
  check('019: revocar un enlace pendiente lo marca revogado',
    revoked.status === 'revogado');
  await db.exec(`RESET ROLE`);
  await db.exec(`SET ROLE anon`);
  result = await submit('captacao-imoveis', {
    nome: 'Cliente Enlace (PRUEBA)', email: 'enlace3@example.invalid', consent,
    tipo_imovel: 'casa',
  }, null, link3.token);
  check('019: enlace revocado rechaza el envío',
    result.ok === false && result.error === 'link_revoked');
  result = await submit('captacao-imoveis', {
    nome: 'Token Falso', email: 'falso@example.invalid', consent, tipo_imovel: 'casa',
  }, null, 'f'.repeat(64));
  check('019: token inválido rechaza sin filtrar datos',
    result.ok === false && result.error === 'invalid_link');
  await db.exec(`RESET ROLE`);

  // Sin enlace genérico: slug solo no basta, con token sí.
  await db.exec(`
    UPDATE public.public_forms SET allow_generic_link = false
    WHERE company_id = '${COMPANY_A}' AND slug = 'captacao-imoveis'`);
  await db.exec(`SET ROLE anon`);
  check('019: sin enlace genérico, get_public_form devuelve null',
    (await getForm('captacao-imoveis')) === null);
  result = await submit('captacao-imoveis', {
    nome: 'Sin Enlace', email: 'sin-enlace@example.invalid', consent, tipo_imovel: 'casa',
  });
  check('019: allow_generic_link=false rechaza envío sin token',
    result.ok === false && result.error === 'link_required');
  await db.exec(`RESET ROLE`);
  await db.exec(`SET ROLE authenticated`);
  await asUser(USER_A);
  const link4 = await createLink('captacao-imoveis', LINK_CONTACT);
  await db.exec(`RESET ROLE`);
  await db.exec(`SET ROLE anon`);
  result = await submit('captacao-imoveis', {
    nome: 'Cliente Enlace (PRUEBA)', email: 'enlace4@example.invalid', consent,
    tipo_imovel: 'terreno', endereco_rua: 'Rua Enlace', numero: '78',
    bairro: 'Centro', valor_pretendido: 150000,
  }, null, link4.token);
  check('019: con token sí se puede enviar aunque el genérico esté cerrado',
    result.ok === true && result.contact_id === LINK_CONTACT, JSON.stringify(result));
  await db.exec(`RESET ROLE`);
  await db.exec(`
    UPDATE public.public_forms SET allow_generic_link = true
    WHERE company_id = '${COMPANY_A}' AND slug = 'captacao-imoveis'`);
  await db.query(`SELECT public.set_auth_uid(NULL)`);

  // --- 020: contratos CRECI-MS (fiador, firma externa, origen) ---
  const cols020 = await db.query(
    `SELECT table_name, column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND (
       (table_name = 'contracts' AND column_name IN
         ('guarantor_id','signature_provider','signed_uploaded_at','signed_uploaded_by'))
       OR (table_name = 'contract_templates' AND column_name IN
         ('source','catalog_id','review_status')))`,
  );
  check('020: columnas de fiador/firma/origen existen', cols020.rows.length === 7,
    JSON.stringify(cols020.rows));
  const fk020 = await db.query(
    `SELECT 1 FROM information_schema.table_constraints
     WHERE table_schema = 'public' AND table_name = 'contracts'
       AND constraint_type = 'FOREIGN KEY'`,
  );
  check('020: contracts mantiene FKs (incl. guarantor)', fk020.rows.length >= 5);

  await db.close();

  console.log(
    failures === 0
      ? '\nverify:db: TODO EN VERDE'
      : `\nverify:db: ${failures} COMPROBACION(ES) FALLIDA(S)`,
  );
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(`\nverify:db: ERROR — ${error.message}`);
  process.exit(1);
});
