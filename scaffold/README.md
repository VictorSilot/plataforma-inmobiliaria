# Scaffold del proyecto — Plataforma Inmobiliaria Inteligente

> **Qué es este documento:** la descripción del andamiaje (scaffold) del proyecto sobre el que arranca la **Etapa 2**. No contiene código: describe la estructura, las dependencias, los pasos de instalación y la definición de terminado. El código se crea en la Etapa 2, después de la autorización de Victor al cierre de la Etapa 1.
>
> **Documentos relacionados:** `docs/arquitectura.md`, `docs/modelo-de-datos.md`, `db/migrations/001_schema_inicial.sql` (Etapa 1) y `docs/plan-de-ejecucion.md` (plan de las 15 etapas).

---

## 1. Stack

| Capa | Tecnología |
|---|---|
| Frontend | React + TypeScript, creado con Vite |
| Enrutado | React Router |
| Estado del servidor / caché de datos | TanStack Query (React Query) |
| Formularios y validación | React Hook Form + Zod |
| Estilos | Tailwind CSS |
| Backend | Supabase: PostgreSQL + Auth + Storage |
| Cliente de Supabase | `@supabase/supabase-js` |
| Pruebas | Vitest + Testing Library (pruebas unitarias y de componentes) |
| Calidad | ESLint + Prettier + TypeScript en modo estricto |
| CI | GitHub Actions |

Las versiones de los paquetes son **la última versión estable disponible en el momento de la instalación**. No se fija ningún número de versión en este documento para no instalar versiones desactualizadas o inexistentes.

---

## 2. Estructura del proyecto

```
plataforma-inmobiliaria/
├── .github/
│   └── workflows/
│       └── ci.yml                 # CI: instala, verifica tipos, lintea y ejecuta pruebas
├── docs/
│   ├── arquitectura.md            # Etapa 1
│   ├── modelo-de-datos.md         # Etapa 1
│   └── plan-de-ejecucion.md       # Plan de las 15 etapas
├── db/
│   └── migrations/
│       └── 001_schema_inicial.sql # Etapa 1: esquema inicial
├── supabase/
│   ├── migrations/                # Copia versionada de las migraciones aplicadas (a partir de la Etapa 2)
│   ├── seed/
│   │   └── seed.sql               # Datos de prueba claramente marcados (solo desarrollo)
│   └── config.toml                # Configuración local de Supabase CLI (sin secretos)
├── src/
│   ├── main.tsx                   # Punto de entrada: monta la app y los proveedores
│   ├── App.tsx                    # Componente raíz: rutas y layout general
│   ├── routes.tsx                 # Definición de rutas (públicas y protegidas)
│   ├── index.css                  # Estilos globales y directivas de Tailwind
│   ├── vite-env.d.ts              # Tipos de las variables de entorno de Vite
│   ├── features/                  # Un módulo por dominio de negocio
│   │   ├── auth/                  # Inicio de sesión, registro, recuperación de contraseña
│   │   ├── empresas/              # Empresa, miembros y roles
│   │   ├── clientes/              # CRM (Etapa 3)
│   │   ├── inmuebles/             # Inmuebles y captaciones (Etapa 4)
│   │   ├── corredores/            # Corredores (Etapa 5)
│   │   ├── visitas/               # Visitas (Etapa 5)
│   │   ├── contratos/             # Contratos y documentos (Etapa 6)
│   │   ├── alquileres/            # Alquileres, cobros y liquidaciones (Etapa 7)
│   │   ├── vistorias/             # Vistorias de entrada y salida (Etapa 8)
│   │   ├── reparaciones/          # Reparaciones, inversiones y reembolsos (Etapa 9)
│   │   ├── evaluaciones/          # Evaluaciones y PTAM (Etapa 10)
│   │   ├── pericias/              # Pericias judiciales (Etapa 11)
│   │   ├── finanzas/              # Finanzas y administración (Etapa 12)
│   │   ├── portal/                # Portal público (Etapa 13)
│   │   ├── ia/                    # Asistente de IA (Etapa 14)
│   │   ├── whatsapp/              # WhatsApp Business (Etapa 14)
│   │   └── auditoria/             # Auditoría y seguridad (Etapa 15)
│   ├── components/                # Componentes compartidos
│   │   ├── ui/                    # Botones, inputs, tablas, modales, etc.
│   │   ├── layout/                # Layout principal, menú lateral, encabezado
│   │   └── guards/                # Protección de rutas por autenticación y rol
│   ├── hooks/                     # Hooks compartidos (p. ej. usuario actual, empresa actual)
│   ├── lib/
│   │   ├── supabase.ts            # Cliente de Supabase (lee las variables de entorno)
│   │   ├── queryClient.ts         # Configuración de TanStack Query
│   │   └── utils.ts               # Utilidades compartidas (formato de moneda, fechas, etc.)
│   ├── types/
│   │   ├── database.ts            # Tipos generados a partir del esquema de Supabase
│   │   └── index.ts               # Tipos compartidos de la aplicación
│   └── styles/                    # Estilos adicionales si hacen falta (por defecto, index.css)
├── tests/
│   ├── setup.ts                   # Configuración global de Vitest y Testing Library
│   └── features/                  # Pruebas por módulo, en espejo de src/features
├── public/                        # Archivos estáticos (favicon, imágenes públicas)
├── .env.example                   # Plantilla de variables de entorno (SOLO marcadores, sin valores reales)
├── .gitignore                     # Debe ignorar .env, .env.local y node_modules, entre otros
├── index.html                     # Plantilla HTML de Vite
├── package.json
├── tsconfig.json                  # TypeScript en modo estricto
├── vite.config.ts                 # Configuración de Vite (incluye el plugin de Vitest)
├── tailwind.config.js             # Configuración de Tailwind CSS
├── postcss.config.js
├── eslint.config.js
├── .prettierrc
└── README.md                      # Este archivo
```

**Reglas de la estructura:**

- Cada módulo de `src/features/<modulo>/` contiene sus propias páginas, componentes, hooks y servicios, y no importa directamente de otro módulo: lo compartido vive en `src/components/`, `src/hooks/` y `src/lib/`.
- Los nombres de carpetas de módulos coinciden con los nombres de las etapas del plan de ejecución, para que siempre se sepa dónde vive cada función.
- Las migraciones de base de datos se numeran en orden (`001`, `002`, …) siguiendo las etapas; cada etapa añade su propia migración y nunca reescribe una migración ya aplicada.

---

## 3. Pasos de instalación (en orden)

Requisitos previos: **Node.js LTS y npm** instalados en la computadora de desarrollo. No se requiere ningún otro programa para el scaffold; Supabase CLI es opcional y se usa solo si Victor lo aprueba en la Etapa 2.

1. **Crear la aplicación Vite con React y TypeScript.**
   Crear el proyecto con la plantilla oficial de Vite para React + TypeScript, en la carpeta del repositorio.
2. **Instalar las dependencias de producción.**
   - `react-router-dom` — enrutado.
   - `@supabase/supabase-js` — cliente de Supabase (Auth, base de datos y Storage).
   - `@tanstack/react-query` — caché y sincronización de datos del servidor.
   - `react-hook-form` — formularios.
   - `zod` — validación de esquemas.
   - `tailwindcss` (con sus dependencias de PostCSS) — estilos.
3. **Instalar las dependencias de desarrollo.**
   - `vitest` y `@testing-library/react` — pruebas.
   - `eslint` y `prettier` — calidad y formato de código.
   - Tipos de TypeScript que falten para las dependencias instaladas.
4. **Configurar Tailwind CSS** según su guía oficial para Vite (directivas en `src/index.css`, configuración de contenido y PostCSS).
5. **Configurar TypeScript en modo estricto** en `tsconfig.json`.
6. **Crear `.env.example`** con los marcadores de variables de entorno (ver sección 4). Crear el archivo `.env.local` real solo en la computadora de desarrollo, con los valores del proyecto Supabase, y verificar que `.gitignore` lo excluye.
7. **Crear el cliente de Supabase** en `src/lib/supabase.ts`, leyendo únicamente las variables de entorno. Sin valores escritos en el código.
8. **Crear la estructura de carpetas** de la sección 2 (vacía al principio salvo los archivos base: `main.tsx`, `App.tsx`, `routes.tsx` y el layout mínimo).
9. **Configurar el CI en `.github/workflows/ci.yml`:** en cada push y pull request, instalar dependencias, verificar tipos (`tsc --noEmit`), ejecutar el linter y ejecutar las pruebas. Si algo falla, el CI marca la rama en rojo y no se fusiona.
10. **Aplicar la migración de la Etapa 1** (ver sección 6) y verificar que la aplicación arranca y se conecta a Supabase.
11. **Primera ejecución de pruebas** (`npm run test`) y primera compilación (`npm run build`) en verde antes de considerar terminado el scaffold.

---

## 4. Variables de entorno (SOLO marcadores)

El archivo `.env.example` contiene **únicamente los nombres de las variables, sin valores reales**. Los valores reales se obtienen del panel de Supabase del proyecto y se guardan solo en el archivo `.env.local` de cada desarrollador o en los secretos del entorno de despliegue. **Nunca se escriben valores reales en el repositorio, en documentos ni en mensajes.**

```env
VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
VITE_SUPABASE_ANON_KEY=TU-CLAVE-ANONIMA
```

- `VITE_SUPABASE_URL`: URL del proyecto Supabase.
- `VITE_SUPABASE_ANON_KEY`: clave anónima (pública) del proyecto Supabase. Es la clave segura para usar desde el navegador; **nunca** se usa aquí la clave de servicio (`service_role`), que es secreta y solo se usa en el servidor.
- No se crea ninguna otra variable de entorno en el scaffold. Las de IA y WhatsApp se añaden en la Etapa 14, también como marcadores.

> ⚠️ **Regla de seguridad:** si un valor real llega a escribirse por error en un archivo del repositorio, se revoca en Supabase y se genera uno nuevo. No basta con borrarlo del archivo.

---

## 5. Cómo ejecutar el proyecto en local

```bash
npm install          # Instala las dependencias
npm run dev          # Inicia el servidor de desarrollo (Vite)
npm run build        # Compila la aplicación para producción
npm run preview      # Sirve la compilación de producción en local
npm run test         # Ejecuta las pruebas con Vitest
npm run lint         # Ejecuta ESLint
npm run typecheck    # Verifica los tipos con TypeScript (tsc --noEmit)
```

Requisitos para que `npm run dev` funcione: archivo `.env.local` con las dos variables de la sección 4 y la migración de la Etapa 1 aplicada en el proyecto Supabase (ver sección 6).

---

## 6. Cómo aplicar la migración de la Etapa 1

La migración inicial es `db/migrations/001_schema_inicial.sql`, escrita en la Etapa 1. Se aplica **una sola vez** sobre el proyecto Supabase vacío, por uno de estos dos caminos (elegir uno en la Etapa 2):

- **Opción A — Editor SQL de Supabase:** abrir el SQL Editor en el panel de Supabase, pegar el contenido de `001_schema_inicial.sql` y ejecutarlo. Verificar que no haya errores y que las tablas existan en el Table Editor.
- **Opción B — Supabase CLI:** vincular el proyecto local con el proyecto remoto y aplicar las migraciones de `supabase/migrations/` con el comando de migración de la CLI. Este camino exige instalar Supabase CLI y es el recomendado cuando el proyecto ya tenga varias migraciones.

Después de aplicarla, verificar: que existan todas las tablas del modelo de datos, que las políticas RLS estén activas y que un usuario de prueba de una empresa no pueda leer datos de otra empresa (prueba definida en la Etapa 1). Las migraciones siguientes (`002`, `003`, …) se aplican en el mismo orden, una por etapa, y nunca se edita una migración ya aplicada: si hay que corregir algo, se escribe una migración nueva.

---

## 7. Definición de terminado del scaffold

El scaffold se considera terminado cuando se cumple **todo** lo siguiente:

- [ ] La aplicación Vite + React + TypeScript arranca con `npm run dev` sin errores.
- [ ] Todas las dependencias de las secciones 1 y 3 están instaladas.
- [ ] La estructura de carpetas de la sección 2 existe con los archivos base.
- [ ] El cliente de Supabase se crea solo desde variables de entorno; no hay ninguna clave ni URL real en el código.
- [ ] `.env.example` existe con solo los marcadores y `.env.local` está ignorado por Git.
- [ ] La migración `001_schema_inicial.sql` está aplicada y verificada en el proyecto Supabase.
- [ ] `npm run build` y `npm run typecheck` pasan sin errores.
- [ ] `npm run lint` pasa sin errores.
- [ ] `npm run test` pasa (al menos la prueba inicial de arranque de la aplicación).
- [ ] El CI de GitHub Actions ejecuta esos mismos pasos en cada push.
- [ ] Este README refleja la estructura real creada (si algo cambió durante la instalación, se actualiza aquí).

Cuando el scaffold cumple esta lista, la Etapa 2 puede comenzar: autenticación, usuarios, empresas y seguridad.
