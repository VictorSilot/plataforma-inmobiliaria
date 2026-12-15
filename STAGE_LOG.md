# Registro de etapas — Plataforma Inmobiliaria Inteligente

**Proyecto:** Plataforma Inmobiliaria Inteligente (Corretora Mariel López — nombre confirmado 2026-12-09 por el sitio público de Victor).
**Stack:** React + TypeScript (Vite) + Supabase (PostgreSQL + Auth + Storage).
**Idioma de la interfaz:** español. Documentos legales en portugués cuando la ley brasileña lo requiera.
**Autorización:** Victor dio autorización general el 2026-12-08 para ejecutar las etapas 2–15 una tras otra, con verificaciones de puerta de etapa, sin pedir autorización por etapa.

## Estado general

| Etapa | Estado | Resultado |
|---|---|---|
| 1. Arquitectura y base de datos | ✅ Completada | Arquitectura, modelo de datos (55 tablas), plan de ejecución, migración 001 (10 tablas, RLS), scaffold README. |
| 2. Autenticación, usuarios, empresas y seguridad | ✅ Completada | Scaffold Vite+React+TS, Auth Supabase, empresas/roles, migración 002, harness PGlite, 30/30 tests, build y verify:db en verde. |
| 3. CRM y gestión de clientes | ✅ Completada | Migración 003, feature clientes completa, 25/25 tests, verify en PGlite en verde. |
| 4. Inmuebles y captaciones | ✅ Completada | Migración 004, feature inmuebles completa, 32/32 tests, PGlite en verde. |
| 5. Corredores y visitas | ✅ Completada | Migración 005, features corredores+visitas, 58/58 tests, verify en PGlite en verde. |
| 6. Contratos y documentos automáticos | ✅ Completada | Migración 006, feature contratos completa, 28/28 tests, PGlite 001–006 en verde. |
| 7. Alquileres, cobros, recibos y liquidaciones | ✅ Completada | Migración 007, feature alquileres completa, 75/75 tests, matemática verificada a mano. |
| 8. Vistorias de entrada y salida | ✅ Completada | Migración 008, feature vistorias completa, 34/34 tests, PGlite 001–008 en verde. |
| 9. Reparaciones, inversiones y reembolsos | ✅ Completada | Migración 009, feature reparaciones completa, 42/42 tests, verify en verde. |
| 10. Evaluaciones inmobiliarias y PTAM | ✅ Completada | Migración 010, feature evaluaciones completa, 49/49 tests, matemática verificada a mano. |
| 11. Pericias judiciales | ✅ Completada | Migración 011, feature pericias completa, 41/41 tests, PGlite 001–009+011 en verde. |
| 12. Finanzas y administración | ✅ Completada | Migración 012, feature finanzas completa, 58/58 tests, matemática verificada a mano. |
| 13. Portal público | ✅ Completada | Migración 013, feature portal completa, 33/33 tests, rutas públicas habilitadas. |
| 14. Inteligencia artificial y WhatsApp | ✅ Completada | Migración 014, asistente local + capa LLM + WhatsApp en simulación, 68/68 tests. |
| 16. Formularios públicos (cierre de brecha) | ⏳ En curso | Módulo de formularios del prompt original (§6) y del modelo (§16) que ninguna etapa 1–15 construyó. |
| 15. Seguridad avanzada, auditoría, backups y pruebas finales | ✅ Completada | Migración 015, auditoría/RLS/LGPD/E2E, 588/588 tests, rls-review en verde. |
| 17. Página principal pública + endurecimiento de errores | ✅ Completada | Página pública en `/` (diseño del sitio de referencia), inicio del panel en `/panel`, ErrorBoundary + `translate="no"`, sin cambios de esquema. Ver sección Etapa 17. |

## Reglas que aplican a todas las etapas

- PostgreSQL/Supabase es la única fuente de verdad. Nunca usar localStorage del navegador como base de datos principal.
- Sin botones decorativos que no funcionen. Sin pagos simulados. Sin datos ficticios presentados como reales.
- Sin secretos, claves ni contraseñas en código ni archivos (solo marcadores en `.env.example`).
- La IA nunca decide asuntos financieros, contractuales o judiciales sin aprobación humana.
- Cumplimiento LGPD: datos mínimos, consentimiento registrado, anonimización prevista.
- Sin porcentajes de comisión, mora ni reglas financieras inventadas: las reglas son configurables por la empresa y sin valor por defecto.
- Datos de prueba claramente marcados como de prueba, solo en archivos `supabase/seed/`.

## Bloqueos por cuentas externas (no se inventan credenciales)

- Proyecto de Supabase: PENDIENTE (Victor debe crearlo y entregar URL + clave anónima).
- Repositorio de GitHub: PENDIENTE (nombre por confirmar; no crear con nombre no confirmado).
- Proyecto de Vercel: PENDIENTE.
- WhatsApp Business: PENDIENTE (verificación de Meta; etapa 14).
- Proveedor de LLM: PENDIENTE (decidir antes de la etapa 14).
- Proveedor de firma electrónica: PENDIENTE (decisión posterior, no en etapa 6).

## Registro por etapa

### Etapa 1 — Arquitectura, planificación y diseño de base de datos (completada 2026-12-08)

- Archivos: `docs/arquitectura.md` (641 líneas), `docs/modelo-de-datos.md` (1.370 líneas, 55 tablas),
  `docs/plan-de-ejecucion.md` (521 líneas), `db/migrations/001_schema_inicial.sql` (572 líneas, 10 tablas, 14 enums, 35 índices, RLS en 10 tablas),
  `scaffold/README.md` (197 líneas).
- Verificación: archivos existen, SQL con paréntesis balanceados, 10 tablas coinciden con el modelo, migraciones 001–015 referenciadas en el plan.
- Pendiente para Etapa 2: unificar nombres de roles semilla (`finance` vs `financial`, `viewer` vs `assistant`); `contacts.responsible_broker_id` y `captures.broker_id` son `uuid` sin FK hasta que la tabla `brokers` llegue en la migración 005 (añadir la FK entonces).

### Etapa 2 — Autenticación, usuarios, empresas y seguridad (completada 2026-12-08, verificada por el coordinador)

- Archivos: `db/migrations/002_usuarios_empresas_roles.sql` (trigger `handle_new_user()`, `seed_system_roles()`, helpers RLS `is_company_admin`/`user_has_role`/`company_has_admin`/`join_company`, endurecimiento RLS por operación); `supabase/seed/seed.sql` + `seed.local.sql`; scaffold completo (Vite + React 19 + TS estricto, React Router 7, TanStack Query, RHF+Zod, Tailwind v4, Vitest); `src/lib/` (supabase, queryClient, utils BRL/fechas, roles), `src/components/` (ui, layout, guards), `src/features/auth/` y `src/features/empresas/`; `scripts/verify-migrations.mjs` (`npm run verify:db`); `.env.example`, `README.md`, CI.
- Verificación del coordinador: `npm run verify:db` TODO EN VERDE (aislamiento por empresa con 2 empresas/usuarios, trigger, bootstrap, join), `npm run typecheck` limpio, `npm test` 30/30, `npm run build` OK (aviso cosmético: chunk 540 kB por supabase-js). Servidor dev probado: muestra "Supabase no configurado" sin proyecto.
- **Corrección del coordinador a la migración 001 (antes de su primera aplicación en ningún sitio):** `current_company_id()` (LANGUAGE sql) se definía antes de la tabla `profiles` y la migración no se podía aplicar en limpio. Se movió la definición a justo antes de la sección RLS. Verificado: `verify:db` sigue en verde. El workaround del harness (pre-crear companies/profiles) queda redundante pero inofensivo.
- Decisiones registradas: roles en español (`administrador, corredor, asistente, financiero, perito`) con claves de programa (`admin, broker, assistant, financial, appraiser`) en `src/lib/roles.ts`; invitación por enlace OTP + `join_company()` (sin service_role en frontend; un Edge Function con token es mejora futura); Tailwind v4 (sin tailwind.config.js); `pdf-lib`/`date-fns` instalados, sin uso hasta etapas 6/10.
- Pendiente (bloqueo externo): sin proyecto de Supabase aún — no se ha probado registro/login/recuperación contra un backend real.

### Etapa 3 — CRM y gestión de clientes (completada 2026-12-08, verificada por el constructor)

- Archivos: `db/migrations/003_crm_clientes.sql` (contact_documents, contact_interactions, contact_tasks + 4 enums que la 001 no definía; RLS por empresa, triggers, índices §21); `src/features/clientes/` (15 archivos: CRUD, perfiles multi-rol, búsqueda/filtros, historial cronológico, consentimiento LGPD, documentos en Storage privado, tareas de seguimiento 30/60/90 días, anonimización); `supabase/seed/seed_003_crm.sql` (datos de prueba); `tests/features/clientes/` (3 archivos).
- Verificación: `npx vitest run tests/features/clientes` 25/25; `npx tsc --noEmit` 0 errores en archivos propios; validación PGlite (001+002+003) TODO EN VERDE con aislamiento por empresa verificado en vivo.
- Decisiones/pendientes: bucket privado `contact-documents` debe crearse en el proyecto Supabase (las migraciones no pueden crearlo); la anonimización no borra archivos ya subidos a Storage; consentimientos registrados como interacciones tipo `note` (no hay tabla de historial de consentimiento en el modelo); texto legal de consentimiento pendiente de Victor o su asesor; FK `contacts.responsible_broker_id` pendiente de la migración 005.

### Etapa 4 — Inmuebles y captaciones (completada 2026-12-08, verificada por el constructor)

- Archivos: `db/migrations/004_inmuebles_captaciones.sql` (solo `property_history` según §5.3; RLS por empresa, trigger, índices §21); `src/features/inmuebles/` (13 archivos: CRUD, filtros avanzados, galería de fotos con degradación a `pendiente/…` sin Supabase, captaciones con validaciones, historial completo de cambios); `supabase/seed/seed_004_inmuebles.sql` (datos de prueba); `tests/features/inmuebles/` (6 archivos).
- Verificación: `npx vitest run tests/features/inmuebles` 32/32; `npx tsc --noEmit` 0 errores en archivos propios; migración 004 aplicada en PGlite efímero (tabla + índices + RLS, CHECK de event_type).
- Decisiones/pendientes: el selector de corredor en captaciones lista usuarios con rol corredor de `profiles` (la tabla `brokers` no existe hasta la 005); la Etapa 5 debe migrar esos valores a `brokers.id` y añadir la FK; bucket `property-photos` debe crearse en el proyecto Supabase; el seed de captación usa el usuario de prueba 33333333-… de `seed.local.sql`.

### Etapa 5 — Corredores y visitas (completada 2026-12-08, verificada por el constructor)

- Archivos: `db/migrations/005_corredores_visitas.sql` (brokers según §11.1 + `brokers.documents` jsonb de metadatos; visits según §7.1; RLS por empresa, triggers, índices §21; FK diferidas `contacts.responsible_broker_id` y `captures.broker_id` con guarda anti-huérfanos); `src/features/corredores/` y `src/features/visitas/` (CRUD corredores con CRECI, ficha con agregados, agenda por día, recordatorios 7 días, registro de resultado con motivo de descarte obligatorio, aviso de solape — no bloqueo); `supabase/seed/seed_005_corredores_visitas.sql` (datos de prueba); `tests/features/corredores/` + `tests/features/visitas/` + `tests/features/mockSupabase.ts`.
- Verificación: `npx vitest run tests/features/corredores tests/features/visitas` 58/58; `npx tsc --noEmit` 0 errores; `npm run verify:db` TODO EN VERDE (incluye 005) + script PGlite del camino de guarda de FK (ambos escenarios en verde).
- Decisiones/pendientes: estado de visita `scheduled` (el modelo no tiene `requested`); solape = aviso, no bloqueo; visitas canceladas/no-show y citas seguidas no avisan; hace falta una migración de datos antes de que las FK existan en una BD con datos de la Etapa 4 (mapear `captures.broker_id`/`contacts.responsible_broker_id` de profile id a `brokers.id`); documentos de corredor son solo metadatos (sin subida de archivos aún); recordatorios solo in-app (WhatsApp en Etapa 14).
- Nota de git: los commits de las etapas 3 y 4 barrieron archivos de la Etapa 5 en curso; se corrige con commit dedicado de la Etapa 5 con `git add` por rutas. En adelante, commits siempre con rutas explícitas.

### Puerta de etapa — Ola 2 (etapas 3, 4 y 5) — VERIFICADA por el coordinador 2026-12-08

- `npm run verify:db` (migraciones 001–005): TODO EN VERDE.
- `npm run typecheck`: limpio. `npm run lint`: 1 error en `src/features/inmuebles/services/photos.ts` (`no-useless-assignment` en `uploaded`) — corregido por el coordinador (reasignación innecesaria en el catch); lint limpio tras la corrección y tests de inmuebles 32/32.
- `npm test`: 20 archivos, 145/145 tests en verde. `npm run build`: OK (aviso cosmético de chunk 540 kB).
- Pendientes que pasan a la siguiente ola: buckets de Storage `contact-documents` y `property-photos` por crear en Supabase; migración de datos profile→broker antes de las FK; texto legal de consentimiento LGPD pendiente de Victor.

### Etapa 6 — Contratos y documentos automáticos (completada 2026-12-08, verificada por el constructor)

- Archivos: `db/migrations/006_contratos_documentos.sql` (contract_templates, contracts, contract_versions según §6 + enums; RLS por empresa, triggers, índices §21); `src/features/contratos/` (15 archivos: plantillas por variables {{...}}, asistente de contrato en 6 pasos, rellenado solo con datos reales, PDF con pdf-lib en es/pt, versiones, aprobación registrada, máquina de estados borrador→activo solo con confirmación explícita); `supabase/seed/seed_006_contratos.sql` (plantilla ejemplo sin validez legal + contrato de prueba en borrador); `tests/features/contratos/` (4 archivos + mockClient).
- Verificación: `npx vitest run tests/features/contratos` 28/28; `npx tsc --noEmit` 0 errores en archivos propios; eslint limpio; PGlite 001–006 + seeds TODO EN VERDE (aislamiento por empresa verificado en vivo).
- Decisiones/pendientes: `contract_templates.language` ('es'|'pt', por defecto 'es') es extensión documentada — Victor debe confirmar el idioma de cada documento (decisión 9 del plan); bucket `contract-documents` por crear en Supabase; `contracts.rental_contract_id` creado SIN FK (la tabla rental_contracts llega en la 007 — la Etapa 7 debe añadir la FK, SQL en el encabezado de la 006); PDF generado en cliente con pdf-lib (la arquitectura prefiere Edge Function — endurecimiento en Etapa 15); sin texto legal inventado; proveedor de firma electrónica pendiente.

### Etapa 7 — Alquileres, cobros, recibos y liquidaciones (completada 2026-12-08, verificada por el constructor)

- Archivos: `db/migrations/007_alquileres_cobros.sql` (rental_contracts, rent_charges, rent_payments, rent_receipts, owner_settlements según §8 + commissions y commission_rules según §11.2–11.3; RLS por empresa, triggers, índices §21, CHECK net = pagado − comisión − gastos); `src/features/alquileres/` (18 archivos: alquileres, calendario mensual de vencimientos con 5 estados, registro de pagos, recibos PDF con desglose completo, liquidaciones a propietarios y comisiones de corredores, reglas de comisión configurables sin valores por defecto); `supabase/seed/seed_007_alquileres.sql` (datos de prueba con valores redondos y totales esperados en comentarios); `tests/features/alquileres/` (6 archivos).
- Verificación: `npx vitest run tests/features/alquileres` 75/75; `npx tsc --noEmit` limpio; eslint limpio; PGlite 001–007 + seeds en verde (aislamiento RLS verificado).
- Matemática verificada a mano: mora diciembre (10 días sobre R$ 2.000,00): multa 2% R$ 40,00 + interés 1%/mes × 10/30 R$ 6,67 = R$ 2.046,67; liquidación enero: R$ 2.000,00 − comisión 10% R$ 200,00 − gastos R$ 50,00 = neto R$ 1.750,00; comisión corredor R$ 200,00.
- Decisiones/pendientes: sin regla de mora configurada = nunca se calculan multa ni intereses (UI lo indica); pagos nunca se borran (corrección con trazabilidad); duplicados = aviso + confirmación; `financial_transaction_id` queda NULL hasta la Etapa 12 (evita doble conteo); recibos en español por ahora (decisión 9 pendiente); recibos PDF aún no se suben a Storage (`pdf_storage_path` NULL); FK diferidas a `financial_transactions` documentadas en el encabezado de la 007.

### Puerta de etapa — Ola 3 (etapas 6 y 7) — VERIFICADA por el coordinador 2026-12-08

- `npm run verify:db` (migraciones 001–007): TODO EN VERDE, ahora aplicando también todos los seeds por etapa en orden.
- `npm run typecheck`: limpio. `npm run lint`: limpio. `npm test`: 30 archivos, 248/248 tests en verde. `npm run build`: OK (aviso cosmético de chunk).
- **Corrección del coordinador a la cadena de seeds:** seed_004 fallaba porque su captación usaba un profile id como `broker_id`, violando la FK de la 005. Solución sin tocar el modelo (`captures.broker_id` sigue NOT NULL según §5.4): seed_004 inserta primero la fila del corredor de prueba (mismos valores que seed_005, que hace ON CONFLICT DO NOTHING) y la captación ya referencia `brokers.id`; seed_005 ya no reasigna. El harness `verify-migrations.mjs` ahora aplica seed_003–007 en orden con conteos.
- Nota: el UUID `66666666-6666-6666-6666-666666666666` se usa a la vez como id del inmueble APT-0001 (seed_004) y del corredor Carlos (seed_005); son tablas distintas, no hay conflicto, pero es confuso — no se refactoriza ahora para no tocar 3 seeds.

### Etapa 8 — Vistorias de entrada y salida (completada 2026-12-08, verificada por el constructor)

- Archivos: `db/migrations/008_vistorias.sql` (inspections + inspection_items según §9; FK a rental_contracts; RLS por empresa, triggers, índices §21); `src/features/vistorias/` (14 archivos: entrada/salida por alquiler, checklist editable, fotos con degradación a `pendiente/…`, comparador entrada/salida, informe PDF, confirmaciones por parte); `supabase/seed/seed_008_vistorias.sql` (entrada + salida del mismo alquiler con 5 diferencias); `tests/features/vistorias/` (5 archivos + mockClient).
- Verificación: `npx vitest run tests/features/vistorias` 34/34; `npx tsc --noEmit` limpio; PGlite efímero 001–008 + seeds en verde (comparación SQL independiente confirma 5 diferencias).
- Decisiones/pendientes: extensiones documentadas (confirmaciones `confirmed_by_{owner,tenant,inspector}_{name,at}` y `comparison_note` en items — la ficha las exige y §9 no tenía columnas; solo las rellena un humano, nunca se valora daño en dinero); bucket `inspection-photos` por crear en Supabase; checklist base genérica editable — Victor debe confirmar su checklist real; PDF en cliente con pdf-lib (Edge Function en Etapa 15).

### Etapa 9 — Reparaciones, inversiones y reembolsos (completada 2026-12-08, verificada por el constructor)

- Archivos: `db/migrations/009_reparaciones.sql` (repair_projects, repair_items, repair_quotes, repair_payments, reimbursement_agreements según §10; RLS por empresa, triggers, índices §21; `repair_payments.financial_transaction_id` sin FK hasta la Etapa 12); `src/features/reparaciones/` (clasificación reparación/inversión, flujo de aprobación con quién/cuándo/cuánto, presupuestos y comprobantes con degradación a `pendiente/…`, reembolsos que nunca superan el gasto aprobado — reforzado en servicio y con CHECKs en BD, totales calculados); `supabase/seed/seed_009_reparaciones.sql` (proyecto de inversión: invertido 1.200, reembolsado 500, pendiente 700); `tests/features/reparaciones/` (6 archivos + mockClient).
- Verificación: `npx vitest run tests/features/reparaciones` 42/42; `npx tsc --noEmit` limpio; eslint limpio; `npm run verify:db` TODO EN VERDE (incluye 009 y seed_009); PGlite efímero: CHECKs bloquean sobrereembolso y saldos incoherentes; RLS en 5/5 tablas.
- Decisiones/pendientes: extensiones documentadas (`kind`, `approved_by/at/value`, `receipt_storage_path`, `recipient_id` — la ficha las exige y §10 no tenía columnas); bucket `repair-documents` por crear en Supabase; quién aprueba es solo puerta de UI (admin/financiero) — Victor no ha confirmado quién solicita/aprueba/paga (decisión pendiente); `financial_transaction_id` FK diferida a la Etapa 12.

### Puerta de etapa — Ola 4 (etapas 8 y 9) — VERIFICADA por el coordinador 2026-12-08

- `npm run verify:db` (migraciones 001–009 + todos los seeds): TODO EN VERDE.
- `npm run typecheck`: limpio. `npm run lint`: 2 errores en `src/features/vistorias/pages/ReportPage.tsx` (comentarios `eslint-disable-next-line react-hooks/exhaustive-deps` sin el plugin instalado) — corregido por el coordinador quitando los comentarios y documentando por qué las dependencias son un subconjunto intencional; lint limpio tras la corrección.
- `npm test`: 41 archivos, 324/324 tests en verde. `npm run build`: OK (aviso cosmético de chunk).
- Limpieza: se eliminó `check009.tmp.mjs` (script efímero de la Etapa 9 dejado en la raíz).

### Etapa 11 — Pericias judiciales (completada 2026-12-08, verificada por el constructor)

- Archivos: `db/migrations/011_pericias.sql` (judicial_cases, case_questions, case_proceedings, case_diligences según §13 + 7 enums; RLS por empresa, triggers, índices §21, UNIQUE (company_id, case_number)); `src/features/pericias/` (14 archivos: expediente con plazos y alertas, quesitos, diligencias, documentos con degradación a `pendiente/…`, laudo BORRADOR en PDF con aprobación explícita, honorarios solo con valores introducidos por el usuario); `supabase/seed/seed_011_pericias.sql` (1 caso con 2 quesitos, 3 actuaciones — 1 plazo próximo, 1 vencido — y 2 diligencias); `tests/features/pericias/` (5 archivos + mockClient).
- Verificación: `npx vitest run tests/features/pericias` 41/41; `npx tsc --noEmit` 0 errores en archivos propios; eslint limpio; PGlite 001–009+011 + seeds TODO EN VERDE (aislamiento RLS verificado en vivo, UNIQUE aplicado).
- Decisiones/pendientes: extensiones documentadas (`laudo_status`, `laudo_approved_by/at`, `laudo_draft` jsonb; `deadline_resolved_at/by`; enum `financial_status` creado aquí — la Etapa 12 debe reutilizarlo, no recrearlo); bucket `case-documents` por crear en Supabase; no hay tabla de gastos por caso en §13 (solo honorarios); laudo siempre BORRADOR hasta aprobación del perito, sin conclusiones inventadas; PDF en cliente con pdf-lib (Edge Function en Etapa 15).

### Etapa 10 — Evaluaciones inmobiliarias y PTAM (completada 2026-12-08, verificada por el constructor)

- Archivos: `db/migrations/010_evaluaciones_ptam.sql` (valuations, comparables, valuation_items según §12 + 4 enums; RLS por empresa, triggers, índices §21); `src/features/evaluaciones/` (ficha de evaluación, biblioteca de comparables con fuente obligatoria, cálculo transparente = promedio simple de valores ajustados con memoria de cálculo completa, PTAM en PDF con BORRADOR hasta aprobación humana, historial por inmueble); `supabase/seed/seed_010_evaluaciones.sql` (1 evaluación con 3 comparables con fuente); `tests/features/evaluaciones/` (5 archivos + mockClient).
- Verificación: `npx vitest run tests/features/evaluaciones` 49/49; `npx tsc --noEmit` limpio; eslint limpio; PGlite 001–010 + seeds en verde (comparable sin fuente rechazado por NOT NULL en BD; matemática verificada por SQL independiente).
- Matemática verificada a mano: C1 430.000 + 10.000 = 440.000,00; C2 470.000 − 15.000 = 455.000,00; C3 460.000 + 5.000 = 465.000,00; promedio 1.360.000 ÷ 3 = R$ 453.333,33.
- Decisiones/pendientes: método provisional = promedio simple de valores ajustados, aislado en `services/calculation.ts` para sustituirlo cuando Victor confirme su método (decisión 10 pendiente); extensiones documentadas (`approved_by/at` en valuations); bucket `valuation-documents` por crear en Supabase; PTAM en cliente con pdf-lib (Edge Function en Etapa 15); aprobación solo por humano (cambiar el valor concluido tras aprobar anula la aprobación).

### Puerta de etapa — Ola 5 (etapas 10 y 11) — VERIFICADA por el coordinador 2026-12-08

- `npm run verify:db` (migraciones 001–011 + todos los seeds): TODO EN VERDE.
- `npm run typecheck`: limpio. `npm run lint`: limpio. `npm test`: 51 archivos, 414/414 tests en verde. `npm run build`: OK (aviso cosmético de chunk).
- **Corrección del coordinador al harness:** el glob de seeds `/^seed_00\d_.*\.sql$/` no cubría `seed_010` ni `seed_011` (se saltaban en silencio). Ampliado a `/^seed_\d+_.*\.sql$/` y añadidos conteos de seeds 008–011.

### Etapa 13 — Portal público (completada 2026-12-08, verificada por el constructor)

- Archivos: `db/migrations/013_portal.sql` (listings, listing_stats, listing_inquiries según §15; RLS por empresa + políticas anon solo para publicados; 3 funciones SECURITY DEFINER; trigger que mueve a rented/sold la publicación cuando el inmueble se alquila/vende); `src/features/portal/` (búsqueda pública con filtros, ficha pública con fotos, formulario de contacto → lead en CRM con origen 'portal', solicitud de visita con status `scheduled`, botón wa.me, panel de publicación, leads, estadísticas); `supabase/seed/seed_013_portal.sql` (2 publicados, 1 borrador, 1 consulta + lead); `tests/features/portal/` (3 archivos + mockClient).
- Verificación: `npx vitest run tests/features/portal` 33/33; `npx tsc --noEmit` 0 errores en archivos propios; eslint limpio; paréntesis SQL balanceados.
- Decisiones/pendientes: **corrección del coordinador:** las rutas públicas `/portal` y `/portal/:listingId` se añadieron a `AUTH_PATHS` en `src/routes.tsx` (sin eso el portal quedaba detrás del login); allow-list de columnas públicas aplicada en el servicio (nunca `select('*')`, nunca datos del propietario, comisiones ni valores internos); extensión documentada `listing_stats.clicks_count` (el panel advierte que los clics solos no miden calidad); visitas desde el portal con status `scheduled` (el modelo no tiene `requested`); sin dominio propio aún (decisión 5); anti-spam/CAPTCHA pendiente para la Etapa 15; fotos públicas con signed URLs del bucket `property-photos` (por crear).

### Etapa 12 — Finanzas y administración (completada 2026-12-08, verificada por el constructor)

- Archivos: `db/migrations/012_finanzas.sql` (accounts, financial_categories, financial_transactions, monthly_results según §14; enum `financial_status` reutilizado de la 011, no recreado; RLS por empresa, triggers, índices §21; índice único parcial anti-duplicados por fuente; FK diferidas de rent_payments/repair_payments/owner_settlements/commissions); `src/features/finanzas/` (cuentas, movimientos por categoría, cuentas por pagar/cobrar, conciliación sin duplicar — `financial_transactions` es la única fuente de verdad del efectivo, con `money_type` own/third_party —, reportes de flujo de caja y resultado mensual, panel financiero); `supabase/seed/seed_012_finanzas.sql` (datos de prueba con totales esperados); `tests/features/finanzas/` (6 archivos + mockClient).
- Verificación: `npx vitest run tests/features/finanzas` 58/58; `npx tsc --noEmit` limpio; eslint limpio; PGlite 001–012 + seeds en verde (índice de dedup rechaza duplicados; conciliación verificada).
- Matemática verificada a mano: Banco 10.000 + 2.046,67 + 2.000 − 1.750 + 200 − 1.200 = R$ 11.296,67 (propio 9.000 + terceros 2.296,67); Caja 500 − 120 = R$ 380,00; total R$ 11.676,67. 2026-01: propio +200, terceros +2.000/−1.750, neto +200.
- Decisiones/pendientes: solo `status='paid'` mueve efectivo (pending/partially_paid nunca afectan saldos); claves de dedup `related_entity_type + related_entity_id`; sin categorías ni cuentas por defecto (Victor las confirma); sin reglas financieras inventadas; `monthly_results` es derivado (se recalcula desde movimientos).

### Puerta de etapa — Ola 6 (etapas 12 y 13) — VERIFICADA por el coordinador 2026-12-08

- `npm run verify:db` (migraciones 001–013 + todos los seeds): TODO EN VERDE, incluida la nueva sección de acceso `anon`.
- `npm run typecheck`: limpio. `npm run lint`: limpio. `npm test`: 60 archivos, 505/505 tests en verde. `npm run build`: OK (aviso cosmético de chunk).
- **Corrección del coordinador — GRANTs faltantes (defecto real):** ninguna migración concedía permisos de tabla, así que en un Supabase real PostgREST fallaría con "permission denied" pese a las políticas RLS. Añadidos: (a) en la migración 002, GRANTs a `authenticated` sobre las tablas existentes + `ALTER DEFAULT PRIVILEGES` para las futuras; (b) en la migración 013, GRANTs a `anon` solo para lo que el portal necesita (SELECT en listings/properties/property_media; INSERT en listing_inquiries/contacts/contact_interactions/visits); (c) en el harness, creación de los roles `anon` y `service_role` (antes solo existía `authenticated`, por eso la 013 fallaba en PGlite) + sección de acceso `anon` con comprobaciones (2 publicados visibles, contactos ilegibles, lead con origen distinto bloqueado, lead portal permitido).
- **Corrección del coordinador — RETURNING como `anon`:** el INSERT de lead del portal fallaba porque `.select('id')` tras el insert exige además SELECT, que `anon` no tiene sobre contacts. El servicio `publicPortal.ts` ahora genera los ids en el cliente (`crypto.randomUUID()`) y los tests se actualizaron (3 tests). Ningún dato de contacto queda expuesto.

### Etapa 14 — Inteligencia artificial y WhatsApp (completada 2026-12-08, verificada por el constructor)

- Archivos: `db/migrations/014_ia_whatsapp.sql` (messages, message_templates, reminders según §17 + 4 enums; RLS por empresa, triggers, índices §21; GRANTs a authenticated; extensión documentada `message_status='simulated'`); `src/features/ia/` (asistente local determinista que responde solo desde datos reales y dice "No tengo ese dato" cuando falta; capa LLM agnóstica por fetch, deshabilitada sin configuración, sin claves en ningún sitio); `src/features/whatsapp/` (cliente Meta Cloud API solo con env, plantillas con variables, motor de recordatorios, bandeja con SIMULADO, puerta de consentimiento, límite 3 mensajes/día por contacto, stub de webhook); `supabase/seed/seed_014_ia_whatsapp.sql` (2 plantillas, 2 mensajes — 1 simulado + 1 recibido —, 2 recordatorios); `tests/features/ia/` + `tests/features/whatsapp/` (8 archivos).
- Verificación: `npx vitest run tests/features/ia tests/features/whatsapp` 68/68; `npx tsc --noEmit` limpio; eslint limpio; `npm run verify:db` TODO EN VERDE (001–014 + todos los seeds); PGlite extra 19/19 (RLS, seeds, aislamiento por empresa).
- Decisiones/pendientes: sin `ai_interactions` en el modelo — el uso de IA se registra en `audit_log` (best-effort: el INSERT desde frontend lo rechaza RLS, solo service_role escribe — queda para el Edge Function `ai-assistant` de la Etapa 15); proveedor LLM sin elegir (decisión 6); sin cuenta WhatsApp Business ni verificación Meta (decisión 4); ningún envío real sin credenciales (modo simulación por defecto); las llamadas reales pertenecen a Edge Functions, nunca al frontend; texto de opt-in de WhatsApp pendiente del asesor.

### Puerta de etapa — Etapa 14 — VERIFICADA por el coordinador 2026-12-08

- `npm run verify:db` (migraciones 001–014 + todos los seeds): TODO EN VERDE.
- `npm run typecheck`: limpio. `npm run lint`: limpio. `npm test`: 68 archivos, 573/573 tests en verde. `npm run build`: OK (aviso cosmético de chunk).

### Etapa 15 — Seguridad avanzada, auditoría, backups y pruebas finales (completada 2026-12-08, verificada por el constructor)

- Archivos: `db/migrations/015_auditoria.sql` (backups y notifications según §18 + enums; trigger genérico `audit_record_change()` en 9 tablas de negocio; endurecimiento RLS documentado); `scripts/rls-review.mjs` (revisión RLS independiente); `src/features/auditoria/` (visor de auditoría con filtros, panel de respaldos con verificación honesta, herramientas LGPD: exportar datos personales como JSON + anonimización verificada); `tests/features/auditoria/` + `tests/e2e/` (3 flujos principales con cliente falso en memoria); `supabase/seed/seed_015_auditoria.sql`; `docs/operacion.md`; `supabase/functions/` (esqueletos whatsapp-send, whatsapp-webhook, ai-assistant, marcados SKELETON, 503/501 sin secretos).
- Verificación: `npm run build` OK; `npm test` 588/588; `npm run verify:db` TODO EN VERDE (001–015 + todos los seeds); `npm run typecheck` limpio; `npm run lint` limpio; `node scripts/rls-review.mjs` TODO EN VERDE (52 tablas con RLS + ≥1 política); `npm audit` NO obtenible aquí (registro interno devuelve 403 policy_denied — registrado en operacion.md §9; debe correrse con acceso al registro público antes del primer despliegue).
- Decisiones/pendientes: la migración 002 concedía INSERT/UPDATE/DELETE por defecto a `authenticated` en tablas futuras — revocado explícitamente para `backups` (solo SELECT) y `notifications` (SELECT + UPDATE); las rutas de auditoría SÍ se descubren por glob en `src/routes.tsx` (el comentario del módulo decía lo contrario — verificado por el coordinador); las 3 tablas de formularios (§16) no existían en ninguna migración — se construyen como Etapa 16 de cierre (ver abajo); el trabajo de restauración de respaldo real sigue bloqueado sin proyecto Supabase.

### Etapa 16 — Formularios públicos (cierre de brecha, completada 2026-12-08, verificada por el constructor)

- Hallazgo de la revisión final: el prompt original (§6) y el modelo de datos (§16) exigen formularios públicos para clientes (candidato a alquiler, comprador, propietario, captación, solicitud de evaluación), pero ninguna ficha de etapa 1–15 los construyó. Se añade como etapa 16 con la autorización general de Victor: migración 016 (public_forms, form_submissions, form_documents), feature `formularios/` (constructor admin + página pública sin login + revisión con decisión humana), seed 016 y tests.
- Archivos: `db/migrations/016_formularios_publicos.sql` (tablas según §16 + RLS por empresa + GRANTs explícitos: `anon` solo SELECT en public_forms de formularios activos/abiertos y INSERT en form_submissions/form_documents; divergencias documentadas en la cabecera: `form_type='valuation_request'` según prompt §6, estados `pending | received | in_review | incomplete_docs | approved | rejected | cancelled` con DEFAULT `received`, extensiones `description`, `fields_schema`, `is_active`, `decision_reason`); `src/features/formularios/` (constructor con campos texto/email/teléfono/fecha/número/select/archivo, página pública `/formularios/<secure_token>` sin login con revisión antes de enviar y captura de cámara, bandeja de envíos con filtros por los 7 estados, revisión con advertencia de documentos faltantes y decisión humana con aprobador + fecha + motivo obligatorio, creación de contacto CRM solo tras aprobación de candidato/comprador); `supabase/seed/seed_016_formularios.sql` (2 formularios activos + 1 envío `received` con 1 documento y RG faltante a propósito); `tests/features/formularios/` (4 archivos).
- Verificación: `npx vitest run tests/features/formularios` 36/36; `npx tsc --noEmit` limpio; eslint limpio; `npm run verify:db` TODO EN VERDE (001–016 + todos los seeds). Un error real encontrado y corregido por esa corrida: `company_id` ambiguo en la política `form_documents_public_insert` (ahora calificado `form_documents.company_id`).
- Decisiones/pendientes: ninguna aprobación/rechazo automático en ningún sitio (`setSubmissionStatus` rechaza `approved`/`rejected`; solo `recordDecision` humana, con motivo, los fija); sin criterios discriminatorios en esquema ni código; bucket `form-documents` aún por crear en Supabase (la página captura metadatos de archivos, no sube bytes sin bucket — declarado honestamente en migración, servicio y página de revisión); `pending` es estado de triaje manual del admin, ningún flujo lo fija automáticamente.

### Puerta de etapa — Etapa 16 + PUERTA FINAL — VERIFICADA por el coordinador 2026-12-08

- **Corrección del coordinador — ruta pública:** añadida la línea `'/formularios/:token'` al conjunto `AUTH_PATHS` de `src/routes.tsx` (mismo patrón de una línea que el portal en la Etapa 13); sin ella la página pública quedaba tras `RequireAuth` y redirigía a `/login`.
- **Corrección del coordinador — `rls-review` desactualizado:** el script aún listaba las 3 tablas de formularios como \"esperadas y ausentes\" (gap de la Etapa 15). Actualizado: cabecera (gap cerrado por la 016), `FORM_TABLES` con comprobación positiva de existencia, y allow-list de `anon` ampliada (`public_forms` en SELECT; `form_submissions`/`form_documents` en INSERT) con su verificación positiva. Las 3 tablas ya pasaban el bucle general de RLS (55 tablas revisadas).
- **Corrección del coordinador — harness:** añadidos conteos de seed 016 en `scripts/verify-migrations.mjs` (2 public_forms, 1 form_submissions de la empresa demo).
- Puerta final completa, todo en verde: `npm run verify:db` TODO EN VERDE (migraciones 001–016 + todos los seeds + aislamiento por empresa + acceso anon); `node scripts/rls-review.mjs` TODO EN VERDE (55 tablas públicas con RLS + ≥1 política; GRANTs anon exactamente la allow-list 013+016); `npm run typecheck` limpio; `npm run lint` limpio; `npm test` **77 archivos, 624/624 tests en verde** (588 de la Etapa 15 + 36 de la Etapa 16); `npm run build` OK (aviso cosmético de chunk: 1.638 kB por supabase-js + módulos; solo advertencia).
- **CONSTRUCCIÓN COMPLETA: etapas 1–16 terminadas.** Queda solo lo bloqueado por cuentas/decisiones de Victor (ver sección final de este archivo y el informe al agente principal): proyecto Supabase, nombre de agencia/repo, dominio, WhatsApp Business + verificación Meta, proveedor LLM, proveedor de firma electrónica, buckets de Storage (8), y decisiones de negocio (roles, comisiones, mora, idioma de documentos, método de valuación, textos LGPD/WhatsApp, DPO, retención, checklist real, responsable de respaldos). Ningún dato real cargado; todo el seed es de prueba y está marcado como tal.

## Etapa 17 — Página principal pública + endurecimiento de errores (2026-12-09)

**Motivo:** Victor pidió que el sitio tuviera una página pública como página principal (como su sitio Corretora Mariel López), con un enlace «Administrador» al panel, y que todo lo que publique en el admin aparezca en el sitio público. Además reportó un crash de React en el sitio («Failed to execute 'insertBefore' on 'Node'», pantalla «¡Error inesperado en la aplicación!»). El crash no se reprodujo, pero se comprobó que Chrome Translate está activo en su navegador y reescribe nodos de texto de React — la causa clásica de ese error.

**Diseño:** copiado del sitio público de Victor (repo `VictorSilot/Corretora-Mariel-Lopez-public`, clonado en `~/workspace/mariel-referencia/`; el repo se hizo público el 2026-12-09). OJO: los archivos que la tarea original listaba (`src/components/Navbar.tsx`, `HeroSection.tsx`, `PropertiesSection.tsx`, `AboutSection.tsx`, `ContactSection.tsx`, `Footer.tsx`) son una plantilla antigua sin marca («Blue Imóveis»); la página real vive en `src/pages/Index.tsx` con `src/components/home/*` + `src/components/layout/*`, y es esa la que se replica: tokens exactos (azul marino `#141f38`, dorado `#e7b008`, Playfair Display), héroe con 3 fotos en rotación cada 5 s, destacados con límite 6, servicios con sus situaciones exactas, sección «Conheça Mariel López», CTA con WhatsApp verde + «Ligar Agora» dorado, y pie con 4 columnas + línea de soporte VSCODEX. NO se copiaron sus migraciones, edge functions ni páginas de admin. El repo de referencia tiene un `.env` con credenciales de Supabase versionado en git y ahora expuesto al ser público: NO se copiaron esos valores a la plataforma ni a ningún archivo/log/reporte; Victor debe eliminar el `.env` del repo (y del historial) y rotar las claves — comunicado por separado.

**Cambios:**
- `src/features/landing/` (nuevo módulo): `pages/LandingPage.tsx` (encabezado fijo + héroe + destacados + servicios + sobre + CTA + pie, en portugués), `pages/LegalPages.tsx` (Privacidad/Términos mínimos y honestos: contenido en preparación), `components/FeaturedListingCard.tsx` (tarjeta como la del sitio de referencia: precio sobre la foto sin decimales, distintivos Disponible/Destaque, operación y tipo, foto genérica de reserva cuando no hay portada), `components/ServiceRequestDialog.tsx` (formulario como el de referencia: nombre ≥2, email válido, WhatsApp 10–15 dígitos, mensaje ≤500; al enviar abre WhatsApp con el mismo mensaje formateado — NO crea lead en el CRM: la plataforma no tiene ese formulario público y la etapa no toca el esquema), `components/icons.tsx` (SVG de trazo propios; el proyecto no tiene lucide-react), `content.ts` (textos/colores exactos del sitio de referencia), `hooks.ts` (favoritos solo en localStorage del visitante), `routes.tsx` (`/`, `/privacidade`, `/termos`).
- `src/routes.tsx`: `'/'`, `'/privacidade'` y `'/termos'` en `AUTH_PATHS` (mismo patrón que `/portal`); el inicio protegido pasa de `/` a `/panel` (nav «Inicio» y destinos post-login a `/panel`). `/login`, `/registro` y las rutas admin no cambian.
- `src/features/portal/pages/PortalListPage.tsx`: `portalFiltersFromSearchParams` acepta además palabras en portugués para `type` (casa→house, apartamento→apartment, terreno→land, comercial→commercial, studio/estúdio→studio, rural→rural, outro→other), como los enlaces del pie de la referencia.
- `src/components/ErrorBoundary.tsx` (nuevo): límite de error raíz en `src/main.tsx`; fallback en español («Algo salió mal», botón «Reintentar» que recarga, nota de contactar a soporte). `index.html`: `translate="no"` en `#root` y `lang="es"` en `<html>` (ya estaba), título y descripción de Corretora Mariel López, fuente Playfair Display (Google Fonts). `src/index.css`: `@theme --font-display` + utilidades `.glass`, `.gradient-gold`, `.text-gradient-gold`, `.shadow-elegant`, `.shadow-gold` (Tailwind v4, sin tailwind.config).
- Sin cambios de esquema/migraciones/RLS ni de flujos de auth. Sin anuncios, estadísticas ni testimonios inventados: el estado vacío es «Nenhum imóvel em destaque no momento.» (la BD real tiene 0 anuncios publicados).

**Pendiente de confirmar por Victor (no inventado):** las estadísticas del héroe (500+, 1.2k+, 98%) son las del sitio de referencia, sin verificar; el sello «CRECI/MS 12345» y los textos «Registro CRECI não configurado» / «Registro CNAI não configurado» son marcadores del sitio de referencia (hay que poner los números reales); los enlaces de Instagram/Facebook del pie NO se copiaron (en la referencia son marcadores instagram.com/seuusuario / facebook.com/suapagina); la sección «Conheça Mariel López» no tiene biografía (el sitio de referencia tiene `about_text` vacío) — muestra «Apresentação em breve.» hasta que Victor aporte texto y foto; «Favoritos» filtra los destacados marcados en este navegador (sin tabla en Supabase).

**Verificación (tras la alineación al diseño exacto del repo):** `npm run typecheck` limpio; `npm run lint` limpio; `npm test` **80 archivos, 638/638 tests en verde** (624 de la Etapa 15 + 14 de la Etapa 17: 5 de landing, 2 de ErrorBoundary, 3 de filtro de texto del portal, 1 de diálogo de servicio, 3 de tipos en portugués de la URL); `npm run build` OK (aviso cosmético de chunk, como siempre). `npm run verify:db` no se repite (sin cambios de esquema). Sin despliegue a Vercel ni push a GitHub (paso aparte): el despliegue en vivo https://plataforma-inmobiliaria-nu.vercel.app sigue en la versión anterior a esta etapa.

## Bloqueado por Victor (cuentas, nombres y decisiones) — resumen final 2026-12-08

1. **Nombre de la agencia / proyecto:** CONFIRMADO 2026-12-09: **Corretora Mariel López** (sitio público de Victor, https://corretora-mariel-lopez.vercel.app/). Los nombres neutros `plataforma-inmobiliaria` se mantienen para GitHub/Supabase/Vercel salvo que Victor pida lo contrario. (¿Mariel Lopez es su esposa? Sin confirmar; no afirmarlo.)
2. **Proyecto Supabase (plan a decidir):** bloquea producción, primera prueba real de respaldo/restauración y cualquier round-trip de auth en vivo. Sin él, la app muestra \"Supabase no configurado\".
3. **Repositorio GitHub + proyecto Vercel + dominio del portal:** pendientes de (1).
4. **WhatsApp Business + verificación Meta:** bloquea el despliegue de `whatsapp-send` / `whatsapp-webhook` (hoy en modo simulación).
5. **Proveedor LLM:** bloquea el despliegue de `ai-assistant` (hoy asistente local determinista, sin modelo).
6. **Proveedor de firma electrónica:** sin elegir.
7. **Buckets de Storage por crear en Supabase:** `contact-documents`, `property-photos`, `contract-documents`, `inspection-photos`, `repair-documents`, `case-documents`, `valuation-documents`, `form-documents`. Sin ellos, las subidas degradan con gracia a filas `pendiente/…`.
8. **Decisiones de negocio abiertas:** lista final de roles/permisos; reglas de comisión, mora y liquidación (sin valores por defecto — configurables); idioma de documentos (es/pt); método de valuación y estructura del PTAM; textos de consentimiento LGPD y opt-in de WhatsApp; contacto del DPO; períodos de retención; quién aprueba reparaciones; checklist real de vistorias; responsable de respaldos y frecuencia de revisión.
9. **`npm audit`:** no obtenible en este entorno (registro interno 403 policy_denied); correr con acceso al registro público antes del primer despliegue.
10. **Carga de datos reales:** requiere autorización explícita de Victor tras la Etapa 15; no se ha cargado nada real.

## Corrección — Enlace de verificación de registro no completaba el acceso (2026-12-10)

**Motivo:** Victor se registró en la plataforma (sitio en vivo) y al abrir el enlace de verificación que le envió Supabase le dio error. La página de retorno `/auth/callback` solo esperaba a que apareciera una sesión: nunca canjeaba un código PKCE (`?code=...`), nunca leía `?error=...` de Supabase y no ofrecía reenviar el enlace. Con un enlace de código, o con un enlace abierto en otro navegador/dispositivo distinto al del registro (el canje PKCE necesita el `code_verifier` guardado en ese navegador), la pantalla se quedaba en «Confirmando tu acceso…» sin explicar nada. Tampoco existía `resend` en ningún flujo.

**Cambios:**
- `src/features/auth/pages/AuthCallbackPage.tsx` (reescrita): canjea `?code=` con `exchangeCodeForSession` y redirige a `/panel` al confirmarse; muestra el motivo real si Supabase rechaza el enlace (`?error=` / `error_description`, p. ej. caducado); explica el caso «otro navegador/dispositivo» cuando el canje falla por el verificador; si nada se completa en 20 s muestra la ayuda en vez de esperar siempre; incluye formulario «Enviar un enlace nuevo» y enlace a `/login` (por si la cuenta ya quedó confirmada).
- `src/features/auth/services/auth.ts`: nuevo `resendConfirmationEmail(email)` (`supabase.auth.resend({ type: 'signup', ... })` con el mismo `emailRedirectTo` a `/auth/callback`).
- `tests/features/auth/authCallback.test.tsx` (nuevo, 4 tests): canje del código PKCE, mensaje del verificador, error de URL sin canje, y reenvío del enlace.

**Pendiente de verificar con Victor (no se puede comprobar desde aquí):** que abra el enlace nuevo en el mismo navegador y dispositivo donde se registró; y en Supabase Dashboard → Authentication → URL Configuration, que Site URL sea `https://plataforma-inmobiliaria-nu.vercel.app` y que Redirect URLs incluya `https://plataforma-inmobiliaria-nu.vercel.app/auth/callback` (si el enlace apuntaba a otra URL, Supabase lo rechaza antes de llegar a la app). Si el error exacto que vio era otro (su mensaje de voz se cortó en «error tres mil…»), pedirle la captura.

**Verificación:** `npm run typecheck` limpio; `npm run lint` limpio; `npm test` **81 archivos, 642/642 tests en verde** (638 de la Etapa 17 + 4 nuevos de `authCallback`); `npm run build` OK (aviso cosmético de chunk, como siempre). `npm run verify:db` no se repite (sin cambios de esquema).

## Etapa 18 — Convites únicos por persona (2026-12-13)

**Motivo:** decisión de Victor: el mecanismo v1 (el invitado se unía con el identificador de la empresa, un único secreto compartido sin vencimiento ni rol) se sustituye por códigos de convite únicos por persona, de un solo uso, generados por el administrador (Mariel López) con el rol definido al invitar. Si un código se filtra, el problema es de esa persona, no de todos.

**Cambios:**
- `db/migrations/017_convites.sql` (nueva): tabla `company_invites` (solo hash SHA-256 del código, rol, correo opcional, vencimiento 7 días, usado/revocado; RLS solo administradores de la empresa; sin DELETE, revocar es UPDATE con historial); `create_company_invite()` SECURITY DEFINER (solo admin, código legible XXXX-XXXX-XXXX de 60 bits generado con funciones del núcleo — md5 sobre dos gen_random_uuid() — para no depender de pgcrypto, ausente en el arnés PGlite); `redeem_company_invite()` SECURITY DEFINER (canje atómico con FOR UPDATE, crea perfil y asigna el rol del convite, errores con prefijo estable `invite_*`); `join_company()` retirada (misma firma, ya no une a nadie: lanza `join_company_retired`); GRANTs: authenticated SELECT/INSERT/UPDATE sin DELETE, anon sin nada, EXECUTE solo authenticated.
- Frontend (pt-BR): `UsersPage` genera convite eligiendo perfil + e-mail opcional, muestra el código una vez con botón copiar, lista convites (pendente/usado/revogado/vencido) y permite revogar pendientes; el enlace de acceso por e-mail se mantiene como ayuda, pero el acceso lo da solo el código. `CompanyOnboardingPage` (modo convite) pide el código, no el identificador de la empresa. Servicios nuevos en `invitations.ts` con errores traducidos; `joinCompany` eliminado de `companies.ts`.
- Verificación: `verify:db` extendido (admin crea, no-admin rechazado, canje crea perfil + rol, segundo canje/vencido/revocado/correo distinto rechazados, join viejo retirado, anon sin privilegios) y `rls-review` (company_invites en la lista denegada de anon; authenticated sin DELETE). De paso, ambos arneses registran citext como instalada (falsa) igual que pgcrypto: sin eso, el `CREATE EXTENSION citext` de la 001 fallaba en este entorno PGlite aunque existiera el dominio de respaldo.

**Pendiente antes de desplegar:** aplicar la migración 017 en el Supabase real (SQL Editor) ANTES de publicar este frontend; sin ella, crear/canjear convites falla porque las funciones no existen. Sin datos reales cargados.

## Etapa 19 — Evolução Mariel López (2026-12-14)

Especificação de 27 seções de Victor, preservando tudo o que funciona.
Auditoria em `docs/AUDITORIA-EVOLUCION.md`, informe em
`docs/INFORME-EVOLUCION.md`, integrações em `docs/INTEGRACIONES.md`.
Migração **018_evolucao_mariel_lopez.sql** (aditiva: CRM ampliado, funil/
rodízio, sales_operations, partner_companies, regularização, DIMOB,
boletos, portal_publications, notification_preferences, legal_bookmarks,
procedure_runs; RLS por company_id) — **aplicar no Supabase real antes do
deploy**. Novo: sidebar hierárquica, dashboard gerencial, cartão de visita
PDF/QR, simulador de reajuste, operações/comissões, associadas,
regularização, DIMOB, funil/rodízio, biblioteca jurídica + procedimentos +
checklists, centro de notificações, catálogo CRECI-MS de referência
(revisar/aprovar antes de uso comercial). Logo oficial de Victor em
`src/assets/logo-mariel.jpg`. Verificação: **715/715 testes (87 arquivos)**,
typecheck/lint/build OK, verify:db e rls-review verdes.

## Etapa 20 — Complemento: sistema exclusivo + formulários (2026-12-14)

Especificação §28–39 de Victor + requisito de links únicos por cliente.
Informe em `docs/INFORME-COMPLEMENTO.md`, detalhe §28/§29 em
`docs/COMPLEMENTO-28-29.md`. §28: criação de empresas eliminada da UI
(`/convite`, acesso só por convite) e bloqueada em BD (019 retira
`companies_insert_authenticated`); company_id/RLS/associadas intactos.
§29: lazy por rota (156 chunks), carga inicial ≈563,5 → ≈194 kB gzip
(−66 %). Formulários: categoria própria na sidebar, captação pública
12 seções (`/formularios/captacao-imoveis`, imóvel preliminar nunca
publicado, valor mínimo interno), pré-análise 6 passos
(`/formularios/pre-analise-financiamento`, cônjuge condicional, estimativa
30 % − compromissos, não é aprovação), links únicos por cliente
(`/formularios/link/:token`, token opaco com hash SHA-256, um só uso,
expiração configurável, rastreabilidade), envio só via RPC SECURITY
DEFINER com honeypot/rate-limit/consentimento LGPD. Migração
**019_formularios_captacao_preanalise.sql** (aditiva + retirada da policy
de criação de empresas; capture_intakes, financing_preanalyses, form_links
com RLS) — **aplicar no Supabase real antes do deploy**. Verificação:
**767/767 testes (93 arquivos)**, typecheck/lint/build OK, verify:db
160 checks e rls-review 287 checks verdes. Pendente: upload público seguro
de anexos (bucket form-documents), revogar GRANTs anon da 016 quando a UI
migrar 100 % a RPC.

## Etapa 21 — Contratos CRECI-MS completos (2026-12-14)

Autorización de Victor. Informe en `docs/INFORME-CONTRATOS-CRECI.md`.
Catálogo CRECI-MS ampliado a **42/42 modelos** del portal (URLs
individuales verificadas, todos PDF extraíbles), estructuras editables
marcadas revisar/aprovar, importación idempotente a `contract_templates`
(botón en Modelos y en el wizard, `source/catalog_id/review_status`).
Autocompletado pt-BR: empresa (CNPJ/CRECI jurídico/dirección), cliente/
comprador/locatário, proprietário/vendedor/locador, fiador, corretor
(CRECI) e imóvel completo al escogerlo (propietario preseleccionado);
fecha de assinatura hoy por defecto, editable; prefill por query params
desde fichas. PDF y previa premium azul marino/dorado con logo dorado y
pie institucional. Flujo gov.br en la ficha: descargar PDF final, firmar
en gov.br, subir firmado como versión final registrada (sin simular
firma). Anclajes client/owner/guarantor/property/broker visibles en
fichas de cliente e inmueble (sección Contratos). Migración
**020_contratos_creci_ms.sql** aditiva (guarantor_id, signature_provider/
signed_uploaded_*, source/catalog_id/review_status) — **aplicar en el
Supabase real antes del deploy**. Pendiente: revisión jurídica de
cláusulas antes de uso comercial; bucket contract-documents.
