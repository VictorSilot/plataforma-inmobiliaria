# Operación — Plataforma Inmobiliaria Inteligente

**Estado:** etapas 1–15 construidas y verificadas en local (sin proyecto de
Supabase todavía). Este documento es la guía de operación para cuando Victor
autorice el uso con datos reales. Sin proyecto de Supabase no hay
producción: la aplicación muestra «Supabase no configurado» y no se puede
iniciar sesión.

Idioma de la interfaz: español. Documentos legales en portugués cuando la
ley brasileña lo requiera (decisión 9 del plan, pendiente de Victor).

---

## 1. Cómo ejecutar la aplicación en local

### Requisitos

- Node.js LTS (22+) y npm.
- Un proyecto de Supabase (ver §2) con las migraciones aplicadas. Sin él,
  la aplicación arranca pero muestra «Supabase no configurado».

### Instalación y arranque

```bash
npm install
cp .env.example .env.local   # completar con la URL y la clave anónima (ver §2)
npm run dev                  # servidor de desarrollo (Vite)
```

`.env.local` nunca se versiona. **Nunca** se usa la clave `service_role` en
el frontend ni se escribe ninguna clave en el repositorio.

### Comandos de verificación

| Comando | Qué verifica |
|---|---|
| `npm run build` | Compilación de producción (tsc + Vite). |
| `npm test` | Pruebas con Vitest (unitarias + e2e de `tests/e2e/`). |
| `npm run verify:db` | Migraciones 001–015 + seeds sobre PGlite (sin Supabase). |
| `node scripts/rls-review.mjs` | RLS en todas las tablas, políticas, GRANTs de `anon`/`authenticated`, trigger de auditoría y append-only de `audit_log`. |
| `npm run typecheck` | `tsc --noEmit`. |
| `npm run lint` | ESLint. |
| `npm audit` | Vulnerabilidades conocidas en dependencias (ver §9). |

Ningún despliegue a staging o producción se hace sin todo lo anterior en
verde.

---

## 2. Crear el proyecto de Supabase y configurar variables

> **Bloqueo actual (decisión 2 del plan, pendiente de Victor):** el
> proyecto de Supabase no existe todavía. Nadie ha creado cuentas,
> repositorios ni despliegues en este proyecto.

1. En [Supabase](https://supabase.com/dashboard), crear un proyecto nuevo
   (organización de la agencia, región más cercana a Campo Grande, plan
   inicial gratuito). Anotar la **URL del proyecto** y la **clave anónima
   (anon key)**. La clave `service_role` se guarda solo en el panel de
   Supabase / secretos de Edge Functions: nunca en el frontend ni en el
   repositorio.
2. Aplicar las migraciones en orden (`db/migrations/001_…` a
   `015_auditoria.sql`) con el SQL Editor o con Supabase CLI. Nunca se
   edita una migración ya aplicada: los cambios van en una migración nueva.
3. Aplicar los seeds **solo en desarrollo / homologación**, nunca en
   producción: `supabase/seed/seed.sql` y `seed.local.sql` (empresa de
   demostración) y luego `seed_003_…` a `seed_015_…` en orden. Todos los
   datos de prueba están marcados como «DATOS DE PRUEBA».
4. Crear los buckets de Storage del §3 (privados).
5. Configurar la autenticación: registro por correo y contraseña. El
   trigger `handle_new_user()` crea el perfil cuando el registro trae
   `company_id` en los metadatos; si no, el usuario completa su empresa
   en la aplicación (flujo de arranque documentado en la Etapa 2).
6. Completar `.env.local`:
   - `VITE_SUPABASE_URL` — URL del proyecto.
   - `VITE_SUPABASE_ANON_KEY` — clave anónima.
   - Las variables de la Etapa 14 (`VITE_LLM_*`, `VITE_WHATSAPP_*`) se
     dejan vacías hasta que se elija proveedor de LLM (decisión 6) y se
     verifique WhatsApp Business (decisión 4). Sin ellas, la IA usa el
     asistente local y WhatsApp funciona en modo simulación (nunca se
     envía nada).
7. Verificar con `npm run verify:db` (local) y, una vez aplicado todo en
   el proyecto, revisar en el panel de Supabase que las 52 tablas
   existen y que RLS está activado en todas.

---

## 3. Buckets de Storage (todos privados)

Crear en el proyecto Supabase, en **Storage**, estos 7 buckets privados.
Las migraciones no pueden crearlos. Los archivos se guardan bajo prefijos
por empresa (`<company_id>/…`) y las políticas de Storage deben verificar
la empresa del solicitante (arquitectura §15.1).

| Bucket | Módulo | Contenido |
|---|---|---|
| `contact-documents` | CRM (Etapa 3) | Documentos de clientes. |
| `property-photos` | Inmuebles (Etapa 4) | Fotos de inmuebles (también las del portal público, con URLs firmadas). |
| `contract-documents` | Contratos (Etapa 6) | PDFs de contratos generados. |
| `inspection-photos` | Vistorias (Etapa 8) | Fotos por ítem de vistoria. |
| `repair-documents` | Reparaciones (Etapa 9) | Presupuestos y comprobantes. |
| `case-documents` | Pericias (Etapa 11) | Documentos del proceso. |
| `valuation-documents` | Evaluaciones (Etapa 10) | Documentos del PTAM. |

Sin bucket, la subida degrada a una ruta `pendiente/…` y el archivo no se
guarda: la interfaz lo indica, pero no finge que se subió.

---

## 4. Respaldos y restauración

La tabla `backups` (§18.2) es el **registro y el estado** de los
respaldos, no el mecanismo. Los respaldos los ejecuta la plataforma.

### Qué hay configurado hoy

- **PITR (Point-in-Time Recovery) de Supabase:** disponible según el plan
  contratado. Es la primera línea de defensa ante corrupción o borrado
  accidental. Verificar en el panel qué plan lo incluye antes de
  contratar.
- **Volcados programados (`pg_dump`)** a almacenamiento independiente de
  Supabase (por ejemplo, un bucket S3/equivalente cifrado, con acceso
  restringido): diaria en producción como mínimo, retención 30 días
  diarios + 12 mensuales. **Pendiente de montar** (trabajo programado:
  GitHub Actions o Edge Function programada; ver §7).
- **Respaldo de Storage:** los archivos se respaldan con la misma
  frecuencia que la base de datos. Un respaldo de la base sin los
  archivos es una recuperación incompleta.
- **Panel de estado:** `/auditoria/respaldos` (solo admin/financiero)
  lista los respaldos registrados con su estado. El botón «Verificar
  respaldo» revisa **solo los metadatos registrados** (estado, ruta,
  tamaño, fechas) y dice siempre que **no se restauró ninguna copia**.

### Procedimiento de restauración (ensayar antes de necesitarlo)

1. Decidir entre PITR (volver a un momento anterior) o volcado
   (restaurar una copia completa). PITR para borrados/corrupciones
   recientes; volcado para fallos del proveedor o de la cuenta.
2. Restaurar **en un entorno aislado primero**, nunca directamente sobre
   producción.
3. Verificar en la copia: que la restauración completa, que los datos
   están íntegros (conteos y muestras), que la aplicación arranca contra
   la copia y que los archivos referenciados existen.
4. Solo entonces, restaurar producción en el orden: base de datos →
   archivos → verificación → reapertura.
5. Registrar la prueba en la tabla `backups` (fecha, responsable,
   resultado) y en el registro de la agencia.

### Estado real hoy (honesto)

> **Ninguna restauración ha sido probada.** No existe proyecto de
> Supabase, así que no existe ninguna copia que restaurar ni ningún
> entorno aislado donde probarla. El seed `seed_015_auditoria.sql`
> registra 1 respaldo «completado» y 1 «fallido» de prueba, pero son
> solo registros de ejemplo: ningún archivo de respaldo existe detrás
> de ellos. La primera prueba de restauración debe hacerse en cuanto
> exista el proyecto, antes de cargar datos reales, y repetirse cada
> trimestre como mínimo. **Un respaldo no probado no es un respaldo.**

### Responsable y frecuencia (pendiente de Victor)

Quién es el responsable de los respaldos y con qué frecuencia se
revisan es una decisión de Victor (plan de ejecución, Etapa 15). Hasta
que se confirme, el responsable es el administrador de la empresa.

---

## 5. Auditoría

- **Tabla `audit_log` (§18.1):** de solo inserción. El trigger
  `audit_record_change()` (migración 015) registra cada INSERT, UPDATE
  y DELETE de `contacts`, `properties`, `contracts`,
  `rental_contracts`, `rent_payments`, `owner_settlements`,
  `financial_transactions`, `valuations` y `judicial_cases`, con actor,
  fecha, tabla, id de registro y datos anterior/nuevo.
- **Visor:** `/auditoria` (solo admin/financiero), con filtros por
  usuario, tabla, acción y fecha. Ni siquiera un administrador puede
  editar ni borrar entradas (RLS + GRANTs lo impiden; lo verifica
  `scripts/rls-review.mjs`).
- **Eventos auditados:** cambios de contactos, inmuebles, contratos,
  avalúos, laudos y transacciones; generación de PDF; envío de
  WhatsApp; exportaciones; uso del asistente de IA (tabla
  `ai_assistant`, solo lectura desde el frontend; el registro durable
  es vía Edge Function, ver §7).
- **Retención:** solo una operación de retención documentada puede
  archivar registros antiguos; nunca se borran desde la aplicación.

---

## 6. LGPD (Lei Geral de Proteção de Dados, Ley n.º 13.709/2018)

Herramientas en `/auditoria/lgpd` (solo admin/financiero).

### Exportar los datos personales de un contacto

1. Buscar el contacto y pulsar «Exportar datos personales (JSON)».
2. Se descarga un JSON con: ficha del contacto, papeles, documentos
   (**solo metadatos**: nombre y ruta en Storage; el contenido de los
   archivos no se incluye y debe descargarse desde Storage),
   interacciones, tareas, visitas, contratos, alquileres, mensajes y
   consultas del portal.
3. La exportación intenta registrarse en `audit_log` (acción
   `export`). En un proyecto real el frontend no puede escribir en
   `audit_log` (solo `service_role`), así que la pantalla indica si
   quedó registrada o no; el registro durable depende de la Edge
   Function (ver §7). La exportación nunca se bloquea por eso.

### Anonimizar un contacto

1. Buscar el contacto y pulsar «Anonimizar contacto…», confirmar dos
   veces.
2. Se enmascaran nombre, documentos (CPF/CNPJ/RG), correo, teléfonos,
   dirección, nacimiento y notas, y el contacto queda archivado. Los
   registros vinculados (contratos, visitas, alquileres) se conservan
   para la trazabilidad del negocio.
3. La anonimización **se verifica releyendo el contacto**: si los
   datos personales siguen visibles, la operación informa del fallo en
   lugar de afirmar que se anonimizó.
4. **Limitación conocida:** los archivos ya subidos a Storage no se
   borran desde aquí (Etapa 3): su eliminación es tarea del
   administrador en Supabase.

### Pendientes de Victor o su asesor

- Texto de consentimiento LGPD que se usa en los formularios (no lo
  redacta la plataforma).
- Texto de opt-in de WhatsApp.
- Encargado de protección de datos (DPO/Encarregado) y su contacto
  para el aviso de privacidad.
- Plazos de retención por tipo de documento.

---

## 7. Edge Functions todavía por desplegar

Las tres funciones existen como **esqueletos documentados** en
`supabase/functions/` (TypeScript, marcados `SKELETON`). **No son
desplegables sin secretos ni sin proyecto de Supabase**, y no hacen
ninguna llamada real: devuelven un error claro que lo indica. Para
activarlas hay que completar los secretos, revisar el contrato de cada
una y desplegarlas con Supabase CLI.

### `whatsapp-send`

Envía un mensaje de plantilla por la API de WhatsApp Business Cloud
(Meta). Contrato exacto (de `src/features/whatsapp/services/whatsappApi.ts`):

- **Entrada (JSON):** `{ to, templateName, languageCode?, parameters?[] }`
  - `to`: número del destinatario en formato internacional.
  - `templateName`: nombre de la plantilla aprobada en Meta.
  - `languageCode`: idioma de la plantilla (por defecto `es`).
  - `parameters`: parámetros de la plantilla, en orden (`{{1}}`, `{{2}}`…).
- **Llamada a Meta:** `POST https://graph.facebook.com/{apiVersion}/{phoneNumberId}/messages`
  con `Authorization: Bearer <token>` y cuerpo:
  `{ messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'template', template: { name, language: { code }, components: [{ type: 'body', parameters: [{ type: 'text', text }] }] } }`.
- **Salida:** `{ mode: 'sent', providerMessageId }` o `{ mode: 'failed', error }`.
- **Secretos:** `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`,
  `WHATSAPP_API_VERSION` (opcional, por defecto `v21.0`).
- **Reglas que debe aplicar el servidor:** límite de 3 mensajes
  iniciados por la empresa por contacto y por día; solo enviar con
  consentimiento registrado (`contacts.consent_lgpd_at`); registrar
  cada envío en `messages` con su `providerMessage_id`. El token de
  Meta nunca vive en el frontend.
- **Bloqueo:** sin cuenta de WhatsApp Business verificada por Meta
  (decisión 4, pendiente de Victor), la función no puede enviar nada.

### `whatsapp-webhook`

Recibe los mensajes entrantes de WhatsApp. Contrato exacto (de
`src/features/whatsapp/services/webhook.ts`):

- **GET (handshake de Meta):** query `hub.mode`, `hub.verify_token`,
  `hub.challenge`. Devuelve `hub.challenge` solo si `mode =
  'subscribe'` y el token coincide con el secreto; en cualquier otro
  caso, rechaza (respuesta vacía / 403).
- **POST (eventos):** payload de Meta
  (`entry[].changes[].value.messages[]`). Extrae solo los mensajes de
  texto (`type: 'text'`) con remitente (`from`), id de Meta (`id`) y
  fecha (`timestamp` en segundos). Ignora estados, imágenes y payloads
  malformados sin lanzar errores.
- **Después del parseo:** registrar cada mensaje en `messages`
  (dirección `inbound`, estado `received`) y conectarlo con el
  contacto por su número (`contacts.whatsapp`) y con la operación
  vinculada.
- **Secreto:** `WHATSAPP_VERIFY_TOKEN` (nunca en el frontend ni en el
  repositorio).
- **Registro en Meta:** registrar la URL de la función en la aplicación
  de Meta y suscribirse a los eventos `messages` (entrantes) y
  `message_status` (entregas/lecturas).
- **Bloqueo:** mismo que `whatsapp-send` (decisión 4).

### `ai-assistant`

Ejecuta la llamada al proveedor de LLM y registra el uso en
`audit_log`. Contrato exacto (de `src/features/ia/llm/provider.ts` y
`src/features/ia/services/audit.ts`):

- **Entrada (JSON):** `{ question, dataSummary }` — `dataSummary` es
  el resumen de datos ya preparado por el asistente local (nunca un
  volcado de la base).
- **Prompt del sistema (fijo):** «Eres un asistente de una
  inmobiliaria. Responde SOLO con los datos que se te proporcionan. Si
  un dato no está en los datos proporcionados, di que no lo tienes;
  nunca inventes valores, clientes, fechas ni documentos. No tomes
  decisiones financieras, contractuales ni judiciales: solo resume y
  sugiere acciones para que una persona las apruebe.»
- **Llamada al proveedor:** `POST {baseUrl}/chat/completions`
  (contrato compatible con OpenAI) con `Authorization: Bearer
  <apiKey>` y cuerpo `{ model, messages: [{ role: 'system', content },
  { role: 'user', content: prompt }] }`.
- **Salida:** `{ text, provider, model, provenance }` donde
  `provenance` es la nota: «Procedencia de los datos: esta respuesta
  se construyó únicamente con datos reales de la empresa leídos de su
  base de datos. Si un dato no estaba registrado, se indica como
  desconocido; ningún valor fue inventado.»
- **Registro:** insertar en `audit_log` (`action = 'view'`,
  `table_name = 'ai_assistant'`, `new_data = { question, mode,
  sources, suggested_action, approved }`). Es la única vía durable de
  registro: el frontend no puede escribir en `audit_log` (RLS).
- **Secretos:** `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL`,
  `LLM_BASE_URL` (opcional; por defecto la compatible con OpenAI).
- **Privacidad:** el prompt lleva solo el resumen necesario; los datos
  enviados no se usan para entrenar modelos salvo que el contrato con
  el proveedor lo garantice por escrito.
- **Bloqueo:** proveedor de LLM sin elegir (decisión 6, pendiente de
  Victor). Sin él, el asistente local sigue funcionando.

---

## 8. Seguridad (resumen operativo)

- **RLS en todas las tablas** (52 tablas) y al menos una política por
  tabla. Verificado por `scripts/rls-review.mjs`.
- **`anon` (portal público) solo puede:** leer anuncios publicados
  (`listings`, `properties`, `property_media`) y crear leads
  (`contacts`, `contact_interactions`, `visits`,
  `listing_inquiries`) con origen `portal`. Nada más.
- **`authenticated`:** lee todas las tablas de su empresa; `audit_log`
  solo lectura; `backups` solo lectura (admin/financiero);
  `notifications` lectura de las propias + marcar como leídas.
- **Roles:** administrador, corredor, asistente, financiero, perito
  (claves `admin`, `broker`, `assistant`, `financial`, `appraiser`).
  La interfaz oculta opciones por rol; la barrera real es RLS.
- **Secretos:** solo en variables de entorno / secretos de Supabase.
  Nunca en el repositorio, ni en el frontend, ni en capturas.
- **Sesiones:** expiración por inactividad; MFA obligatorio para admin
  (cuando se configure en Supabase Auth).
- **Respuesta a incidentes (básico):** (1) detectar y contener (revocar
  la sesión o clave afectada, suspender el usuario si hace falta); (2)
  evaluar el alcance (qué datos, cuántos titulares); (3) notificar al
  admin y, si la LGPD lo exige, a la ANPD y a los titulares afectados
  en el plazo legal; (4) corregir la causa; (5) registrar el incidente
  y la lección aprendida.

---

## 9. Auditoría de dependencias

`npm audit` se ejecuta en cada puerta de etapa y su resumen queda aquí.
Última ejecución: Etapa 15, 2026-12-08.

> **Resultado de la Etapa 15: sin informe.** `npm audit` no pudo
> ejecutarse en este entorno: el registro de paquetes devuelve
> `403 Forbidden — policy_denied` en el endpoint de auditoría
> (`POST https://registry.npmjs.org/-/npm/v1/security/audits/quick`),
> bloqueado por la política del registro interno. No es un informe
> limpio ni una lista de vulnerabilidades: **la auditoría de
> dependencias no se pudo realizar aquí**. Debe ejecutarse desde un
> entorno con acceso al registro público (o con `npm audit` en CI) y
> su resumen debe añadirse a esta sección antes del primer despliegue.
> Las vulnerabilidades no se corrigen subiendo versiones mayores sin
> anotarlo: cualquier actualización se registra con su motivo.

---

## 10. Qué falta antes de usar datos reales

1. **Autorización expresa de Victor** después de ver los resultados de
   la Etapa 15 (plan de ejecución, §1.2).
2. **Proyecto de Supabase** (decisión 2) + buckets del §3 + Edge
   Functions del §7 (o decisión explícita de dejarlas para después).
3. **Primera prueba de restauración** (§4) con datos de prueba, antes
   de cargar datos reales.
4. **Nombre de la agencia/proyecto** (decisión 1: «Corretora Mariel
   Lopez», por confirmar) y repositorio de GitHub (decisión 3).
5. **Dominio del portal** (decisión 5) si el portal va a tener
   dirección propia.
6. **Decisiones de negocio pendientes:** roles y permisos finales
   (7), reglas de comisiones/mora/liquidación (8), idioma de los
   documentos (9), método de evaluación y estructura del PTAM (10),
   textos legales de consentimiento y opt-in (§6), quién aprueba
   reparaciones, checklist real de vistorias, responsable de respaldos
   (§4).
7. **Tablas de formularios no construidas:** `public_forms`,
   `form_submissions` y `form_documents` (§19 del modelo) no existen en
   ninguna migración: el módulo de formularios nunca se construyó. No
   bloquea la operación; queda como trabajo futuro si Victor lo pide.
8. **Registro de rutas de auditoría:** las rutas `/auditoria`,
   `/auditoria/respaldos` y `/auditoria/lgpd` existen en el módulo
   (`src/features/auditoria/routes.tsx`) pero todavía no están
   registradas en `src/routes.tsx`: hay que añadir sus `featureRoutes`
   y `navItems` como se hizo con los demás módulos.
