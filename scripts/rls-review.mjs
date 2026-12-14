// ============================================================================
// Plataforma Inmobiliaria Inteligente — Revisión de RLS y permisos
// Uso: `node scripts/rls-review.mjs`  (no hay script npm; ver docs/operacion.md)
//
// Complementa scripts/verify-migrations.mjs (que NO se toca): este
// script NO concede permisos de más. Aplica las migraciones 001–015
// sobre PGlite tal como quedan y comprueba, contra el esquema real:
//   1. TODAS las tablas de negocio tienen RLS activado.
//   2. TODAS tienen al menos una política.
//   3. Los GRANTs de `authenticated` coinciden con lo esperado
//      (audit_log: solo SELECT; backups: solo SELECT;
//      notifications: SELECT + UPDATE; el resto: SELECT como mínimo).
//   4. Los GRANTs de `anon` coinciden EXACTAMENTE con la allow-list
//      del portal (migración 013) y nada más.
//   5. El trigger de auditoría de la migración 015 registra INSERT /
//      UPDATE / DELETE con actor, tabla, registro y datos.
//   6. audit_log es append-only para la app (sin INSERT/UPDATE/DELETE
//      para authenticated) y backups/notifications respetan sus
//      políticas por rol y por usuario.
//
// GAP CERRADO en la Etapa 16: las 3 tablas de formularios del inventario
// del modelo §19 (public_forms, form_submissions, form_documents) ahora
// existen (migración 016) y se revisan como cualquier otra tabla pública.
// La allow-list de anon creció en la 016: SELECT sobre public_forms e
// INSERT sobre form_submissions / form_documents (solo formularios
// activos, envío con status 'received').
//
// El arranque de PGlite (extensiones, stub de auth, pre-paso de la
// migración 001) sigue el mismo patrón documentado en
// scripts/verify-migrations.mjs; este script es independiente para no
// modificar ese arnés.
// ============================================================================

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MIGRATIONS_DIR = path.join(ROOT, 'db', 'migrations');
const SEED_015 = path.join(ROOT, 'supabase', 'seed', 'seed_015_auditoria.sql');
const SEED_LOCAL = path.join(ROOT, 'supabase', 'seed', 'seed.local.sql');

// Tablas del inventario del modelo §19 creadas por la migración 016
// (Etapa 16). Se verifican como el resto: RLS activado y ≥ 1 política.
const FORM_TABLES = ['public_forms', 'form_submissions', 'form_documents',
  'capture_intakes', 'financing_preanalyses', 'form_links'];

// Allow-list del portal para `anon` (migración 013) + formularios (016).
const ANON_SELECT = ['listings', 'properties', 'property_media', 'public_forms'];
const ANON_INSERT = ['contacts', 'contact_interactions', 'visits', 'listing_inquiries', 'form_submissions', 'form_documents'];
// Tablas sensibles sobre las que `anon` NO debe tener ningún privilegio.
const ANON_DENIED = [
  'audit_log',
  'backups',
  'notifications',
  'companies',
  'profiles',
  'contracts',
  'rental_contracts',
  'financial_transactions',
  'valuations',
  'judicial_cases',
  'company_invites',
  'capture_intakes',
  'financing_preanalyses',
  'form_links',
];

let failures = 0;

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures += 1;
    console.error(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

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

  // -- 0. Extensiones (mismo patrón que verify-migrations.mjs). --------
  console.log('== extensiones ==');
  try {
    await db.exec('CREATE EXTENSION IF NOT EXISTS pgcrypto;');
    console.log('  ok  pgcrypto disponible');
  } catch {
    const maxOid = await db.query('SELECT COALESCE(MAX(oid), 0)::bigint AS m FROM pg_class');
    const oid = Number(maxOid.rows[0].m) + 1000;
    await db.exec(
      `INSERT INTO pg_extension (oid, extname, extowner, extnamespace, extrelocatable, extversion) VALUES (${oid}, 'pgcrypto', 10, 11, true, '1.3')`,
    );
    await db.exec('CREATE EXTENSION IF NOT EXISTS pgcrypto;');
    console.log(
      '  ok  pgcrypto registrado como instalado (falso); gen_random_uuid() es del núcleo',
    );
  }
  const citextAvailable = await db
    .query("SELECT 1 FROM pg_available_extensions WHERE name = 'citext'")
    .then((r) => r.rows.length > 0)
    .catch(() => false);
  if (citextAvailable) {
    await db.exec('CREATE EXTENSION IF NOT EXISTS citext;');
    console.log('  ok  citext disponible como extensión');
  } else {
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

  // -- 1. Stub de auth + roles (mismo patrón que verify-migrations.mjs).
  console.log('== stub de auth ==');
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (
      id uuid PRIMARY KEY,
      email text,
      encrypted_password text,
      raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE OR REPLACE FUNCTION auth.uid()
    RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid;
    $$;
    CREATE OR REPLACE FUNCTION public.set_auth_uid(p_user_id uuid)
    RETURNS void LANGUAGE sql AS $$
      SELECT set_config('app.current_user_id', COALESCE(p_user_id::text, ''), false);
    $$;
  `);
  await db.exec(`
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
    GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
  `);
  console.log(
    '  ok  esquema auth (users, auth.uid, set_auth_uid) + roles anon/authenticated/service_role',
  );

  // -- 2. Migraciones 001–015 (con el pre-paso de 001). ------------------
  console.log('== migraciones ==');
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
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
  for (const file of files) {
    const sql = readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    await db.exec(sql);
    console.log(`  ok  ${file} aplicada`);
  }
  // NOTA: a propósito NO hay GRANT general a `authenticated` aquí (a
  // diferencia de verify-migrations.mjs): los permisos que se comprueban
  // son solo los que conceden las propias migraciones (002: GRANTs +
  // ALTER DEFAULT PRIVILEGES; 013: anon; 014 y 015: GRANTs explícitos).

  // -- 3. RLS activado + al menos una política en cada tabla. -----------
  console.log('== RLS en todas las tablas ==');
  const tables = await db.query(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);
  const tableNames = tables.rows.map((r) => r.table_name);
  const rls = await db.query(`
    SELECT relname, relrowsecurity FROM pg_class
    WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'
  `);
  const rlsByTable = new Map(rls.rows.map((r) => [r.relname, r.relrowsecurity]));
  const policies = await db.query(`
    SELECT tablename, count(*)::int AS n FROM pg_policies
    WHERE schemaname = 'public' GROUP BY tablename
  `);
  const policyCount = new Map(policies.rows.map((r) => [r.tablename, r.n]));
  for (const table of tableNames) {
    check(`RLS activado en public.${table}`, rlsByTable.get(table) === true);
    check(
      `al menos una política en public.${table}`,
      (policyCount.get(table) ?? 0) >= 1,
      `tiene ${policyCount.get(table) ?? 0}`,
    );
  }
  console.log(`  info  ${tableNames.length} tablas públicas revisadas`);
  for (const formTable of FORM_TABLES) {
    check(
      `tabla ${formTable} existe (formularios 016/019)`,
      tableNames.includes(formTable),
    );
  }

  // -- 4. GRANTs de authenticated. ---------------------------------------
  console.log('== GRANTs authenticated ==');
  const privs = await db.query(`
    SELECT table_name,
           has_table_privilege('authenticated', 'public.' || table_name, 'SELECT') AS sel,
           has_table_privilege('authenticated', 'public.' || table_name, 'INSERT') AS ins,
           has_table_privilege('authenticated', 'public.' || table_name, 'UPDATE') AS upd,
           has_table_privilege('authenticated', 'public.' || table_name, 'DELETE') AS del
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);
  const byTable = new Map(privs.rows.map((r) => [r.table_name, r]));
  for (const row of privs.rows) {
    check(`authenticated puede leer public.${row.table_name}`, row.sel === true);
  }
  const auditPrivs = byTable.get('audit_log');
  check(
    'audit_log: authenticated solo SELECT (append-only, sin INSERT/UPDATE/DELETE)',
    auditPrivs.sel === true &&
      auditPrivs.ins === false &&
      auditPrivs.upd === false &&
      auditPrivs.del === false,
    JSON.stringify(auditPrivs),
  );
  const backupPrivs = byTable.get('backups');
  check(
    'backups: authenticated solo SELECT (la plataforma escribe vía service_role)',
    backupPrivs.sel === true &&
      backupPrivs.ins === false &&
      backupPrivs.upd === false &&
      backupPrivs.del === false,
    JSON.stringify(backupPrivs),
  );
  const notifPrivs = byTable.get('notifications');
  check(
    'notifications: authenticated SELECT + UPDATE (marcar leída), sin INSERT/DELETE',
    notifPrivs.sel === true &&
      notifPrivs.ins === false &&
      notifPrivs.upd === true &&
      notifPrivs.del === false,
    JSON.stringify(notifPrivs),
  );

  const invitePrivs = byTable.get('company_invites');
  check(
    'company_invites: authenticated SELECT/INSERT/UPDATE, sin DELETE (revocar = UPDATE)',
    invitePrivs.sel === true &&
      invitePrivs.ins === true &&
      invitePrivs.upd === true &&
      invitePrivs.del === false,
    JSON.stringify(invitePrivs),
  );

  const linkPrivs = byTable.get('form_links');
  check(
    'form_links: authenticated SELECT/UPDATE, sin INSERT/DELETE (crear = RPC, historial)',
    linkPrivs.sel === true && linkPrivs.ins === false &&
      linkPrivs.upd === true && linkPrivs.del === false,
    JSON.stringify(linkPrivs),
  );
  const rpcPrivs = await db.query(`
    SELECT has_function_privilege('anon', 'public.submit_public_form(text,jsonb,text,text)', 'EXECUTE') AS anon_submit,
           has_function_privilege('anon', 'public.get_public_form(text)', 'EXECUTE') AS anon_get,
           has_function_privilege('anon', 'public.get_public_form_link(text)', 'EXECUTE') AS anon_get_link,
           has_function_privilege('anon', 'public.create_form_link(text,uuid,text,text,text,int)', 'EXECUTE') AS anon_create_link,
           has_function_privilege('authenticated', 'public.create_form_link(text,uuid,text,text,text,int)', 'EXECUTE') AS auth_create_link,
           has_function_privilege('authenticated', 'public.revoke_form_link(uuid)', 'EXECUTE') AS auth_revoke_link`);
  check(
    'RPCs 019: anon solo envía/consulta; crear/revocar enlaces es de authenticated',
    rpcPrivs.rows[0].anon_submit === true && rpcPrivs.rows[0].anon_get === true &&
      rpcPrivs.rows[0].anon_get_link === true &&
      rpcPrivs.rows[0].anon_create_link === false &&
      rpcPrivs.rows[0].auth_create_link === true &&
      rpcPrivs.rows[0].auth_revoke_link === true,
    JSON.stringify(rpcPrivs.rows[0]),
  );

  // -- 5. GRANTs de anon: EXACTAMENTE la allow-list del portal (013) + formularios (016). ----------
  console.log('== GRANTs anon (allow-list del portal, migraciones 013 + 016) ==');
  for (const table of ANON_SELECT) {
    const r = await db.query(
      `SELECT has_table_privilege('anon', 'public.${table}', 'SELECT') AS p`,
    );
    check(`anon: SELECT sobre ${table}`, r.rows[0].p === true);
  }
  for (const table of ANON_INSERT) {
    const r = await db.query(
      `SELECT has_table_privilege('anon', 'public.${table}', 'INSERT') AS p`,
    );
    check(`anon: INSERT sobre ${table}`, r.rows[0].p === true);
  }
  for (const table of ANON_DENIED) {
    const r = await db.query(`
      SELECT has_table_privilege('anon', 'public.${table}', 'SELECT') AS sel,
             has_table_privilege('anon', 'public.${table}', 'INSERT') AS ins,
             has_table_privilege('anon', 'public.${table}', 'UPDATE') AS upd,
             has_table_privilege('anon', 'public.${table}', 'DELETE') AS del
    `);
    const row = r.rows[0];
    check(
      `anon: sin ningún privilegio sobre ${table}`,
      row.sel === false && row.ins === false && row.upd === false && row.del === false,
      JSON.stringify(row),
    );
  }
  // Y anon no debe tener SELECT sobre contacts ni INSERT sobre listings.
  const anonExtra = await db.query(`
    SELECT has_table_privilege('anon', 'public.contacts', 'SELECT') AS contacts_sel,
           has_table_privilege('anon', 'public.listings', 'INSERT') AS listings_ins,
           has_table_privilege('anon', 'public.properties', 'INSERT') AS properties_ins
  `);
  check(
    'anon: sin SELECT sobre contacts ni INSERT sobre listings/properties',
    anonExtra.rows[0].contacts_sel === false &&
      anonExtra.rows[0].listings_ins === false &&
      anonExtra.rows[0].properties_ins === false,
  );

  // -- 6. Trigger de auditoría (migración 015) + append-only. ------------
  console.log('== trigger de auditoría (015) ==');
  const COMPANY = 'c0000000-0000-0000-0000-00000000000c';
  const ADMIN = 'c1111111-1111-1111-1111-111111111111';
  const BROKER = 'c2222222-2222-2222-2222-222222222222';
  await db.exec(`
    INSERT INTO auth.users (id, email) VALUES
      ('${ADMIN}', 'admin-c@example.invalid'),
      ('${BROKER}', 'corredor-c@example.invalid')
    ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.companies (id, legal_name, email, status) VALUES
      ('${COMPANY}', 'Empresa C (DATOS DE PRUEBA)', 'c@example.invalid', 'active')
    ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.profiles (id, company_id, full_name, email, status) VALUES
      ('${ADMIN}', '${COMPANY}', 'Admin C', 'admin-c@example.invalid', 'active'),
      ('${BROKER}', '${COMPANY}', 'Corredor C', 'corredor-c@example.invalid', 'active')
    ON CONFLICT (id) DO NOTHING;
  `);
  await db.query(`SELECT public.seed_system_roles('${COMPANY}')`);
  await db.exec(`
    INSERT INTO public.user_roles (company_id, user_id, role_id)
    SELECT '${COMPANY}', '${ADMIN}', id FROM public.roles WHERE company_id = '${COMPANY}' AND name = 'administrador'
    ON CONFLICT (company_id, user_id, role_id) DO NOTHING;
    INSERT INTO public.user_roles (company_id, user_id, role_id)
    SELECT '${COMPANY}', '${BROKER}', id FROM public.roles WHERE company_id = '${COMPANY}' AND name = 'corredor'
    ON CONFLICT (company_id, user_id, role_id) DO NOTHING;
  `);

  await db.exec(`SET ROLE authenticated`);
  const asUser = async (userId) => {
    await db.query(`SELECT public.set_auth_uid('${userId}')`);
  };
  await asUser(ADMIN);
  const CONTACT_ID = 'c4444444-4444-4444-4444-444444444444';
  await db.query(`
    INSERT INTO public.contacts (id, company_id, full_name, status)
    VALUES ('${CONTACT_ID}', '${COMPANY}', 'Contacto Auditado (DATOS DE PRUEBA)', 'active')
  `);
  await db.query(`
    UPDATE public.contacts SET status = 'inactive' WHERE id = '${CONTACT_ID}'
  `);
  await db.query(`DELETE FROM public.contacts WHERE id = '${CONTACT_ID}'`);

  // El trigger escribe aunque authenticated no tenga INSERT en audit_log.
  await db.exec(`RESET ROLE`);
  const auditRows = await db.query(`
    SELECT action, table_name, record_id, actor_id, old_data, new_data
    FROM public.audit_log
    WHERE company_id = '${COMPANY}' AND record_id = '${CONTACT_ID}'
    ORDER BY created_at
  `);
  check(
    'trigger: INSERT en contacts genera fila en audit_log',
    auditRows.rows.some(
      (r) =>
        r.action === 'insert' &&
        r.table_name === 'contacts' &&
        r.actor_id === ADMIN &&
        r.new_data?.full_name === 'Contacto Auditado (DATOS DE PRUEBA)',
    ),
    `${auditRows.rows.length} fila(s)`,
  );
  check(
    'trigger: UPDATE en contacts genera fila con old_data y new_data',
    auditRows.rows.some(
      (r) =>
        r.action === 'update' &&
        r.old_data?.status === 'active' &&
        r.new_data?.status === 'inactive',
    ),
  );
  check(
    'trigger: DELETE en contacts genera fila con old_data y new_data NULL',
    auditRows.rows.some(
      (r) => r.action === 'delete' && r.old_data?.status === 'inactive' && r.new_data === null,
    ),
  );

  // Append-only: authenticated no puede escribir ni borrar en audit_log.
  await db.exec(`SET ROLE authenticated`);
  await asUser(ADMIN);
  let directInsertBlocked = false;
  try {
    await db.query(`
      INSERT INTO public.audit_log (company_id, actor_id, action, table_name)
      VALUES ('${COMPANY}', '${ADMIN}', 'view', 'contacts')
    `);
  } catch {
    directInsertBlocked = true;
  }
  check('audit_log: authenticated no puede insertar directamente', directInsertBlocked);
  // UPDATE/DELETE: sin privilegio de tabla, PostgREST/Postgres responde
  // "permission denied" en lugar de 0 filas — ambas cosas son bloqueo.
  let auditUpdateBlocked = false;
  try {
    const auditUpdate = await db.query(`
      UPDATE public.audit_log SET action = 'view'
      WHERE company_id = '${COMPANY}' AND record_id = '${CONTACT_ID}' AND action = 'insert'
      RETURNING id
    `);
    auditUpdateBlocked = auditUpdate.rows.length === 0;
  } catch {
    auditUpdateBlocked = true;
  }
  check('audit_log: authenticated no puede actualizar filas', auditUpdateBlocked);
  let auditDeleteBlocked = false;
  try {
    const auditDelete = await db.query(`
      DELETE FROM public.audit_log
      WHERE company_id = '${COMPANY}' AND record_id = '${CONTACT_ID}'
      RETURNING id
    `);
    auditDeleteBlocked = auditDelete.rows.length === 0;
  } catch {
    auditDeleteBlocked = true;
  }
  check('audit_log: authenticated no puede borrar filas', auditDeleteBlocked);
  await db.exec(`RESET ROLE`);

  // -- 7. backups y notifications: políticas por rol y por usuario. ------
  console.log('== políticas backups / notifications ==');
  await db.exec(`
    INSERT INTO public.backups (id, company_id, type, status, storage_path, size_bytes, started_at, finished_at)
    VALUES ('cc000000-0000-0000-0000-000000000001', '${COMPANY}', 'full', 'done', 'backups/prueba/full.dump', 1024, now(), now());
    INSERT INTO public.notifications (id, company_id, user_id, type, title, message)
    VALUES
      ('cc000000-0000-0000-0000-000000000002', '${COMPANY}', '${ADMIN}', 'system', 'Aviso para admin', 'Mensaje de prueba para el admin.'),
      ('cc000000-0000-0000-0000-000000000003', '${COMPANY}', '${BROKER}', 'task', 'Aviso para corredor', 'Mensaje de prueba para el corredor.');
  `);
  await db.exec(`SET ROLE authenticated`);
  await asUser(ADMIN);
  let rows = await db.query(`SELECT id FROM public.backups`);
  check('backups: el admin ve los respaldos de su empresa', rows.rows.length === 1);
  await asUser(BROKER);
  rows = await db.query(`SELECT id FROM public.backups`);
  check('backups: el corredor NO ve los respaldos (solo admin/financiero)', rows.rows.length === 0);
  rows = await db.query(`SELECT id FROM public.notifications`);
  check(
    'notifications: el corredor solo ve SUS notificaciones',
    rows.rows.length === 1 && rows.rows[0].id === 'cc000000-0000-0000-0000-000000000003',
    `vio ${rows.rows.length}`,
  );
  // Marcar como leída la propia notificación: permitido.
  let markReadOk = true;
  try {
    await db.query(`
      UPDATE public.notifications SET status = 'read', read_at = now()
      WHERE id = 'cc000000-0000-0000-0000-000000000003'
    `);
  } catch {
    markReadOk = false;
  }
  check('notifications: el usuario puede marcar SU notificación como leída', markReadOk);
  // Marcar como leída la notificación de otro: bloqueado (0 filas).
  const foreignUpdate = await db.query(`
    UPDATE public.notifications SET status = 'read'
    WHERE id = 'cc000000-0000-0000-0000-000000000002'
    RETURNING id
  `);
  check(
    'notifications: el usuario NO puede tocar notificaciones ajenas',
    foreignUpdate.rows.length === 0,
  );
  await db.exec(`RESET ROLE`);

  // -- 8. Seed 015 (datos de prueba) + función de auditoría. -------------
  console.log('== seed 015 ==');
  await db.exec(readFileSync(SEED_LOCAL, 'utf8'));
  await db.exec(readFileSync(SEED_015, 'utf8'));
  const seedAudit = await db.query(`
    SELECT count(*)::int AS n FROM public.audit_log
    WHERE id IN ('a1500000-0000-0000-0000-000000000001', 'a1500000-0000-0000-0000-000000000002', 'a1500000-0000-0000-0000-000000000003')
  `);
  check('seed 015: 3 filas de audit_log de prueba', seedAudit.rows[0].n === 3);
  const seedBackups = await db.query(`
    SELECT status, count(*)::int AS n FROM public.backups
    WHERE id IN ('b1500000-0000-0000-0000-000000000001', 'b1500000-0000-0000-0000-000000000002')
    GROUP BY status ORDER BY status
  `);
  check(
    'seed 015: 1 respaldo exitoso y 1 fallido de prueba',
    seedBackups.rows.length === 2 &&
      seedBackups.rows.some((r) => r.status === 'done' && r.n === 1) &&
      seedBackups.rows.some((r) => r.status === 'failed' && r.n === 1),
  );
  const fn = await db.query(`
    SELECT proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND proname = 'audit_record_change'
  `);
  check('existe la función public.audit_record_change()', fn.rows.length === 1);
  const triggers = await db.query(`
    SELECT tgname FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND tgname LIKE 'trg_audit_%' AND NOT t.tgisinternal
  `);
  check(
    'triggers de auditoría en las 9 tablas de negocio',
    triggers.rows.length === 9,
    `${triggers.rows.length} trigger(s)`,
  );

  await db.close();

  console.log(
    failures === 0
      ? '\nrls-review: TODO EN VERDE'
      : `\nrls-review: ${failures} COMPROBACIÓN(ES) FALLIDA(S)`,
  );
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(`\nrls-review: ERROR — ${error.message}`);
  process.exit(1);
});
