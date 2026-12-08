# Plataforma Inmobiliaria Inteligente

Aplicación web real de gestión para una pequeña inmobiliaria en Campo Grande, MS, Brasil
(corretaje, avalúos/PTAM y pericia judicial). Interfaz en español. Stack: React + TypeScript
(Vite) en el frontend y Supabase (PostgreSQL + Auth + Storage) en el backend.

> **Estado — Etapa 2:** autenticación, empresas, usuarios y roles con aislamiento entre
> empresas (RLS). Los módulos de negocio (CRM, inmuebles, visitas, contratos…) llegan en
> las etapas siguientes. Ver `docs/plan-de-ejecucion.md` y `STAGE_LOG.md`.

> **Proyecto de Supabase pendiente:** todavía no existe el proyecto de Supabase. Sin él, la
> aplicación muestra la pantalla «Supabase no configurado» y no se puede iniciar sesión. La
> base de datos se puede verificar sin Supabase con `npm run verify:db`.

## Requisitos

- Node.js LTS (22+) y npm.
- Un proyecto de Supabase (cuando Victor lo cree) con las migraciones aplicadas.

## Instalación

```bash
npm install
cp .env.example .env.local   # completar con la URL y la clave anónima del proyecto Supabase
```

`.env.local` nunca se versiona (ver `.gitignore`). **Nunca** se usa la clave `service_role`
en el frontend.

## Cómo ejecutar

```bash
npm run dev        # servidor de desarrollo (Vite)
npm run build      # compilación de producción (tsc + vite build)
npm run preview    # sirve la compilación de producción en local
npm run test       # pruebas con Vitest
npm run test:watch # pruebas en modo observador
npm run lint       # ESLint
npm run typecheck  # tsc --noEmit
npm run verify:db  # verifica las migraciones con PGlite (sin Supabase)
```

## Base de datos

Las migraciones viven en `db/migrations/` y se aplican en orden:

| Migración                         | Contenido                                                                                                                                                                                                                                       |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `001_schema_inicial.sql`          | Núcleo (Etapa 1): companies, profiles, roles, user_roles, contacts, properties, captures, audit_log + RLS inicial.                                                                                                                              |
| `002_usuarios_empresas_roles.sql` | Etapa 2: trigger `handle_new_user()` en `auth.users`, función `seed_system_roles()`, funciones de ayuda RLS (`is_company_admin`, `user_has_role`, `company_has_admin`, `join_company`) y RLS endurecido en companies/profiles/roles/user_roles. |

Aplicar en Supabase con el SQL Editor (o Supabase CLI) en ese orden. Nunca se edita una
migración ya aplicada: los cambios van en una migración nueva.

### Verificación sin Supabase

`npm run verify:db` usa `@electric-sql/pglite` (PostgreSQL en proceso) y:

1. Crea un esquema `auth` de prueba (`auth.users` + `auth.uid()` ajustable por sesión)
   antes de aplicar las migraciones.
2. Aplica `db/migrations/*.sql` en orden.
3. Comprueba que existan las tablas, que RLS esté activado y que existan las políticas y
   funciones de la Etapa 2.
4. Ejecuta una prueba de aislamiento con dos empresas y dos usuarios (cada uno solo ve
   los datos de su empresa; un corredor no puede asignar roles; sin sesión no se ve nada).
5. Aplica `supabase/seed/seed.local.sql` (solo datos de prueba) y verifica la empresa demo.

Nota: si PGlite no trae la extensión `citext`, el arnés crea un dominio de respaldo
`citext AS text` antes de las migraciones (documentado en `scripts/verify-migrations.mjs`).
En Supabase se usa el `citext` real.

### Datos de prueba (solo desarrollo, nunca en producción)

- `supabase/seed/seed.sql`: empresa «Inmobiliaria Demo (DATOS DE PRUEBA)» + sus 5 roles del
  sistema. No crea usuarios: se crean desde la aplicación o el panel de Auth.
- `supabase/seed/seed.local.sql`: lo mismo + usuarios stub en `auth.users` (solo PGlite).

## Roles del sistema

La base de datos guarda el nombre del rol **en español** en `roles.name`:

| Nombre (BD)     | Clave de programa | Alcance                                           |
| --------------- | ----------------- | ------------------------------------------------- |
| `administrador` | `admin`           | Gestiona usuarios, roles y la empresa. Ve todo.   |
| `corredor`      | `broker`          | Sus captaciones y operaciones asignadas.          |
| `asistente`     | `assistant`       | Apoyo operativo: agenda, registros y seguimiento. |
| `financiero`    | `financial`       | Cobros, pagos e informes financieros.             |
| `perito`        | `appraiser`       | Avalúos y pericias judiciales asignados.          |

El mapa nombre ↔ clave vive en `src/lib/roles.ts`. La barrera real de permisos es RLS en
la base de datos; la interfaz solo oculta opciones.

## Invitaciones (Etapa 2)

No existe tabla de invitaciones. El flujo es:

1. El administrador invita desde «Usuarios y roles» → «Invitar usuario»: la aplicación
   envía un enlace de acceso por correo con Supabase Auth (`signInWithOtp`).
2. El invitado entra con el enlace y se une a la empresa con su identificador (visible en
   «Mi empresa») mediante la función `public.join_company()`.
3. El administrador le asigna los roles en «Usuarios y roles».

Limitación conocida: el identificador de la empresa es el único secreto del paso 2. En una
etapa posterior se sustituirá por invitaciones con token de un solo uso vía Edge Function
con `service_role`, que además asignará el rol en el momento de la invitación. Ver
`src/features/empresas/services/invitations.ts`.

## Estructura del proyecto

```
src/
├── main.tsx / App.tsx          # Entrada y componente raíz
├── routes.tsx                  # Descubre módulos con import.meta.glob('./features/*/routes.tsx')
├── index.css                   # Tailwind
├── lib/                        # supabase.ts, queryClient.ts, utils.ts, roles.ts
├── hooks/                      # useCurrentUser, useCurrentCompany
├── components/
│   ├── ui/                     # Button, Input, Select, Modal, Table, Badge, Alert, Card
│   ├── layout/                 # AppLayout (menú + barra superior), SupabaseNotConfigured
│   └── guards/                 # RequireAuth, RequireRole
├── features/
│   ├── auth/                   # login, registro, recuperación, callback
│   ├── empresas/               # empresa, usuarios y roles, perfil, alta inicial
│   └── home/                   # inicio (sin routes.tsx: no es un módulo enchufable)
└── types/                      # database.ts (manual; se generará con supabase gen types)
```

Cada módulo nuevo de `src/features/<modulo>/routes.tsx` exporta `featureRoutes` y
`navItems`; `src/routes.tsx` lo descubre solo, sin editarlo.

## Documentación

- `docs/arquitectura.md` — arquitectura completa.
- `docs/modelo-de-datos.md` — modelo de datos (55 tablas), referencia de nombres.
- `docs/plan-de-ejecucion.md` — plan de las 15 etapas.
- `scaffold/README.md` — andamiaje original (Etapa 1).
- `STAGE_LOG.md` — registro de etapas y decisiones.
