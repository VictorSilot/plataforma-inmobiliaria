# Arquitectura — Plataforma Inmobiliaria Inteligente

**Proyecto:** Plataforma Inmobiliaria Inteligente
**Etapa:** 1 — Diseño (sin código de aplicación, sin despliegue)
**Fecha:** 8 de diciembre de 2026
**Ámbito:** Agencia inmobiliaria pequeña en Campo Grande, MS, Brasil. Usuarios con interfaz en español.
**Documentos compañeros:** `docs/modelo-de-datos.md` (modelo de datos y esquema) y `docs/plan-de-ejecucion.md` (plan de ejecución por etapas).
**Estado:** Documento de diseño. Ninguna decisión de este documento crea cuentas, repositorios, despliegues ni claves. Las decisiones abiertas están recogidas en la sección final y las debe confirmar Victor.

---

## 1. Resumen ejecutivo

La Plataforma Inmobiliaria Inteligente es una aplicación real de gestión para una corretora que también ejerce como avaliadora imobiliária y perita judicial. No es una demostración ni un prototipo visual: cada módulo debe persistir datos reales en una base de datos, reflejar el estado real del negocio y producir documentos reales (contratos, laudos, informes de vistoria) con validez operativa.

La plataforma cubre todo el ciclo de vida de una operación inmobiliaria:

1. Captación de contactos (propietarios, inquilinos, compradores, fiadores).
2. Captación y publicación de inmuebles.
3. Alquileres y ventas.
4. Contratos y documentos en PDF.
5. Visitas y agenda.
6. Vistorias de entrada y salida.
7. Reparaciones e inversiones en inmuebles.
8. Corretores y comisiones.
9. Avalúos y PTAM (Parecer Técnico de Avaliação Mercadológica) con comparables.
10. Pericia judicial.
11. Finanzas (cobros, pagos, cuentas por recibir/pagar).
12. Portal público de inmuebles.
13. Asistente de IA, integración con WhatsApp Business API, panel de control (dashboard) y administración multi-empresa (SaaS) a futuro.

El proyecto se construye en 15 etapas. Esta Etapa 1 define únicamente la arquitectura: qué se construye, con qué tecnología, cómo se organizan los módulos, cómo se protegen los datos y en qué orden se tomarán las decisiones. El código empieza en etapas posteriores, siguiendo el plan de `docs/plan-de-ejecucion.md`.

---

## 2. Objetivos

### 2.1. Objetivos de negocio

- **Una sola fuente de verdad.** Un contacto, un inmueble, un contrato o una transacción existen una sola vez en el sistema. Todos los módulos leen y escriben sobre los mismos registros; no hay copias paralelas en planillas, chats o papel que se desincronicen.
- **Trazabilidad completa.** Cada operación relevante (captación, visita, contrato, pago, avalúo, laudo) queda registrada con quién la hizo, cuándo y sobre qué registro. Esto es imprescindible para la actividad de pericia judicial y para la rendición de cuentas ante propietarios e inquilinos.
- **Documentos reales y versionados.** Contratos, aditivos, informes de vistoria, PTAM y laudos se generan como PDF a partir de plantillas versionadas, con los datos reales del sistema, y quedan archivados junto a la operación que los originó.
- **Cobro y pago bajo control.** El módulo financiero conoce cada alquiler, cada comisión y cada gasto de reparación, con vencimientos, estados (pendiente, pagado, vencido) y conciliación.
- **Comunicación registrada.** Los mensajes de WhatsApp enviados desde la plataforma quedan asociados al contacto y a la operación correspondiente, con consentimiento (opt-in) registrado.
- **Portal público confiable.** Los inmuebles publicados muestran información real y actualizada; cuando un inmueble se alquila o se vende, deja de aparecer como disponible sin intervención manual.
- **Escalabilidad futura a SaaS.** La arquitectura nace preparada para servir a varias inmobiliarias (multi-tenancy), aunque la versión 1 (v1) opera con una sola empresa.

### 2.2. Objetivos técnicos

- Aplicación web responsive (escritorio y móvil), en español, usable por la corretora en campo (visitas, vistorias con fotos).
- Persistencia real en PostgreSQL; ningún dato de negocio vive principalmente en el navegador.
- Seguridad por defecto: autenticación real, autorización por roles, aislamiento por empresa (tenancy) aplicado en la base de datos, no solo en la interfaz.
- Código modular: cada módulo es independiente en su lógica pero comparte el mismo núcleo de datos, autenticación y auditoría.
- Despliegue reproducible y con entornos separados (desarrollo, homologación, producción).
- Observabilidad: registros (logs), errores y métricas suficientes para detectar fallos antes de que los note el usuario.

---

## 3. Principios de diseño

Estos principios son reglas, no sugerencias. Cualquier decisión de implementación en etapas posteriores que los contradiga debe justificarse por escrito y aprobarse antes de ejecutarse.

1. **Persistencia real.** Todos los datos de negocio (contactos, inmuebles, contratos, pagos, visitas, vistorias, avalúos, mensajes) se guardan en PostgreSQL a través de Supabase. El navegador no es una base de datos.
2. **Sin `localStorage` como base de datos primaria.** El almacenamiento local del navegador puede usarse solo para preferencias de interfaz efímeras (por ejemplo, tema claro/oscuro o filtros de una sesión) y nunca para registros de negocio, borradores de contratos ni datos de clientes. Si el usuario borra los datos del navegador o cambia de dispositivo, nada de negocio se pierde.
3. **Sin datos falsos.** No se inventan clientes, inmuebles, precios, comparables, avalúos ni transacciones. Los datos de ejemplo, si existen en desarrollo, se marcan explícitamente como datos de prueba (`seed`) y nunca se migran a producción. Un avalúo o un PTAM sin comparables reales no se genera: el sistema lo bloquea y lo indica.
4. **Sin botones decorativos.** Todo botón, enlace o acción visible ejecuta una función real o no existe. Si una función pertenece a una etapa posterior, no se muestra en la interfaz hasta que esté implementada; se documenta en el plan, no se simula en pantalla.
5. **Una sola fuente de verdad.** Contactos e inmuebles son entidades únicas compartidas por todos los módulos. Un cambio en el teléfono de un propietario se refleja en CRM, contratos, finanzas y WhatsApp al mismo tiempo porque todos leen el mismo registro.
6. **La seguridad vive en el backend.** Las reglas de acceso se aplican en la base de datos (Row Level Security, RLS) y en las Edge Functions. La interfaz puede ocultar opciones, pero nunca es la única barrera: ocultar un botón no es proteger un dato.
7. **Todo cambio importante deja rastro.** La tabla de auditoría registra quién, cuándo, qué y sobre qué registro. No hay ediciones silenciosas de contratos, valores de avalúo ni pagos.
8. **Los documentos son datos, no archivos sueltos.** Cada PDF generado queda vinculado a su operación, con su plantilla y su versión. Regenerar un contrato produce una nueva versión; nunca se sobrescribe el documento original sin dejar constancia.
9. **La IA asiste, no decide.** El asistente de IA resume, redacta borradores y busca información en los datos reales del sistema. Ninguna decisión financiera, contractual o judicial se toma automáticamente: siempre requiere aprobación humana explícita.
10. **Lo simple primero, lo complejo después.** La v1 cubre una sola empresa, un solo idioma de interfaz (español) y los flujos esenciales. Multi-tenancy SaaS, suscripciones y funciones avanzadas de IA se diseñan ahora, pero se implementan después, sin reescribir la base.

---

## 4. Stack propuesto

### 4.1. Resumen del stack

| Capa | Tecnología | Notas |
|---|---|---|
| Frontend | React + TypeScript (Vite) | SPA responsive; TypeScript estricto |
| Lenguaje | TypeScript en frontend y backend | Un solo lenguaje en todo el proyecto |
| Backend / BaaS | Supabase (PostgreSQL, Auth, Storage, Realtime, Edge Functions) | Ver justificación en 4.2 |
| API de datos | PostgREST (auto-generada por Supabase) + RLS | Sin API REST propia en v1 |
| Lógica de servidor | Supabase Edge Functions (Deno/TypeScript) | PDF, WhatsApp, IA, webhooks |
| Almacenamiento de archivos | Supabase Storage (buckets privados + URLs firmadas) | Fotos, documentos, PDFs |
| Tiempo real | Supabase Realtime | Dashboard, notificaciones, cambios de estado |
| PDF | Generación en servidor con `pdf-lib` para documentos estructurados; renderizador headless (ver 9) para plantillas complejas | Ver sección 9 |
| IA | LLM mediante Edge Functions (proveedor por decidir, ver 15) | Solo con datos reales y RLS |
| Mensajería | WhatsApp Business Cloud API (Meta) | Ver sección 10 |
| Pruebas | Vitest (unitarias) + Playwright (e2e) | Ver sección 14 |
| CI/CD | GitHub Actions | Ver sección 14 |
| Hospedaje frontend | Vercel (o equivalente estático) | Por confirmar en 15 |

### 4.2. Justificación de la elección de Supabase

Las preferencias solicitadas eran: React, TypeScript, responsive, PostgreSQL, Supabase o equivalente, API, arquitectura modular, generación de PDF, IA y WhatsApp Business API. El stack propuesto las respeta todas. La elección de Supabase como backend se justifica así:

- **PostgreSQL real, no una abstracción.** Supabase es PostgreSQL gestionado. El modelo de datos (ver `docs/modelo-de-datos.md`) usa tipos, restricciones, índices y claves foráneas reales de PostgreSQL. Si en el futuro se migrara a otro PostgreSQL, el esquema migra con herramientas estándar. No hay dependencia de un formato de datos propietario.
- **Autenticación y autorización integradas.** Supabase Auth (correo/contraseña, con opción de MFA) cubre el inicio de sesión, la recuperación de contraseña y las sesiones. RLS aplica las reglas de acceso directamente en las consultas, lo que convierte a la base de datos en la barrera de seguridad, no a la interfaz.
- **Menos código de infraestructura, más código de negocio.** Para una agencia pequeña con un equipo de desarrollo reducido, no tener que construir ni mantener un servidor de API propio, un servicio de archivos y un sistema de autenticación desde cero reduce drásticamente el riesgo y el tiempo hasta la primera versión útil. La lógica de servidor que sí hace falta (PDF, WhatsApp, IA) vive en Edge Functions, que son funciones pequeñas, versionadas y desplegables por separado.
- **Tiempo real sin infraestructura adicional.** Realtime permite que el dashboard y las listas (por ejemplo, nuevas visitas o pagos recibidos) se actualicen sin recargar la página, usando la misma base de datos y las mismas reglas RLS.
- **Copias de seguridad y restauración gestionadas.** Supabase ofrece PITR (recuperación a un punto en el tiempo) en los planes que lo incluyen, y PostgreSQL permite volcados (`pg_dump`) programados. Ver sección 13.
- **Escalabilidad suficiente para v1 y para SaaS.** PostgreSQL con RLS por `company_id` es un patrón probado de multi-tenancy (ver sección 12). El volumen de una agencia pequeña —y de decenas de agencias pequeñas en el futuro— está muy por debajo de los límites de esta arquitectura.

**Desviaciones y matices respecto a las preferencias solicitadas:**

- **No hay un servidor de API propio (Express/NestJS/FastAPI) en v1.** La API es PostgREST, generada automáticamente por Supabase a partir del esquema, más Edge Functions para la lógica que no cabe en una consulta. Esto no es una renuncia a tener API: es una API real, documentada (OpenAPI) y con autenticación. Si en el futuro aparece lógica que PostgREST + Edge Functions no cubren bien, se puede añadir un servicio de API propio sin cambiar el esquema ni el frontend, porque ambos ya hablan con la base de datos a través de una capa de servicios (ver 5.3).
- **El frontend es una SPA, no renderizado en servidor (SSR).** Para una aplicación de gestión con inicio de sesión obligatorio, una SPA con Vite es más simple de desplegar y de mantener que Next.js/SSR. El portal público (ver sección 11) es la única parte que podría beneficiarse de SSR/SEO en el futuro; en v1 se sirve como parte de la misma SPA con metaetiquetas básicas, y la decisión de separar el portal con SSR se revisa cuando el tráfico lo justifique.
- **TypeScript estricto en todo el proyecto.** Tanto el frontend (React) como las Edge Functions (Deno) usan TypeScript. Los tipos de la base de datos se generan desde Supabase (`supabase gen types`) y se comparten, de modo que un cambio de columna que rompa el frontend se detecta en compilación, no en producción.
- **Deno en Edge Functions, no Node.js.** Es una consecuencia de Supabase Edge Functions, no una preferencia de lenguaje: el código sigue siendo TypeScript y las dependencias se gestionan con importaciones estándar. La lógica de negocio compartida (validaciones, cálculos de comisiones) se escribe de forma compatible con ambos entornos.

### 4.3. Lo que el stack no incluye (deliberadamente, en v1)

- **Sin ORM propio en el frontend.** Las consultas se hacen con el cliente `supabase-js` tipado. Añadir un ORM (Prisma/Drizzle) sobre Supabase duplicaría la capa de datos sin beneficio en v1; se reevalúa si aparece un servicio de API propio.
- **Sin microservicios.** La aplicación es modular (ver sección 6), no distribuida. Dividirla en servicios antes de tener usuarios reales multiplicaría la complejidad operativa sin beneficio.
- **Sin caché distribuida (Redis) en v1.** PostgreSQL con índices adecuados cubre el volumen previsto. Si el portal público crece, se añade caché en esa capa, no en el núcleo.
- **Sin aplicación móvil nativa en v1.** La web responsive cubre el uso en campo (fotos de vistoria, consultas en visitas). Una app nativa se evalúa después, reutilizando la misma API.

---

## 5. Arquitectura del sistema

### 5.1. Diagrama general

```mermaid
flowchart TB
    subgraph Usuarios
        U1[Corretora / Admin]
        U2[Corretor]
        U3[Avaliador / Perito]
        U4[Financeiro]
        U5[Visitante del portal público]
        U6[Cliente por WhatsApp]
    end

    subgraph Frontend["Frontend — React + TypeScript (Vite)"]
        SPA[SPA de gestión<br/>CRM, inmuebles, contratos,<br/>finanzas, dashboard]
        PORTAL[Portal público<br/>listados de inmuebles]
    end

    subgraph Supabase["Supabase"]
        AUTH[Auth<br/>sesiones, MFA]
        API[PostgREST<br/>API de datos + RLS]
        RT[Realtime<br/>actualizaciones en vivo]
        DB[(PostgreSQL<br/>datos + RLS + auditoría)]
        ST[Storage<br/>buckets privados]
        EF[Edge Functions<br/>PDF · WhatsApp · IA · webhooks]
    end

    subgraph Externos["Servicios externos"]
        WA[WhatsApp Business<br/>Cloud API — Meta]
        LLM[Proveedor de LLM<br/>por decidir]
        MAIL[Correo transaccional<br/>por decidir]
    end

    U1 & U2 & U3 & U4 --> SPA
    U5 --> PORTAL
    U6 <--> WA
    SPA --> AUTH
    SPA --> API
    SPA --> RT
    SPA --> ST
    PORTAL --> API
    API --> DB
    RT --> DB
    EF --> DB
    EF --> ST
    EF <--> WA
    EF <--> LLM
    EF --> MAIL
    WA --> EF
```

### 5.2. Capas y responsabilidades

| Capa | Responsabilidad | Qué NO hace |
|---|---|---|
| **Frontend (SPA React)** | Presentar datos, capturar entradas del usuario, validar en cliente (formato, campos obligatorios), gestionar navegación y estado de interfaz. | No decide permisos; no calcula valores que deban ser confiables (comisiones, saldos); no genera PDFs finales; no guarda datos de negocio en el navegador. |
| **PostgREST + RLS** | Exponer las tablas como API, aplicar las reglas de acceso por usuario, rol y empresa en cada consulta. | No ejecuta lógica de negocio compleja (cálculos multi-tabla, integraciones externas). |
| **Edge Functions** | Lógica de servidor: generación de PDF, envío y recepción de WhatsApp, llamadas al LLM, webhooks, tareas programadas (vencimientos, recordatorios), validaciones que deben ser confiables. | No sustituyen a la base de datos; no guardan estado propio salvo colas o cachés efímeras documentadas. |
| **PostgreSQL** | Fuente única de verdad: datos, restricciones de integridad, auditoría, políticas RLS, funciones y triggers para reglas que deben cumplirse siempre (por ejemplo, impedir borrar un contrato con pagos asociados). | No llama a servicios externos directamente (salvo extensiones explícitamente aprobadas); no genera archivos. |
| **Storage** | Guardar fotos, documentos escaneados y PDFs generados en buckets privados, con acceso solo por URL firmada de corta duración. | No es público por defecto; ningún bucket de documentos internos es público. |
| **Servicios externos** | WhatsApp (mensajería), LLM (asistencia), correo transaccional (notificaciones). | No guardan datos de negocio; no tienen acceso directo a la base de datos. |

### 5.3. Separación frontend / backend

La separación es contractual, no solo de carpetas:

- **El frontend nunca accede a la base de datos sin pasar por PostgREST/RLS o por una Edge Function.** No hay credenciales de servicio (`service_role`) en el frontend, nunca. La clave `service_role` vive solo en las Edge Functions y en los trabajos de mantenimiento, y su uso queda registrado.
- **Toda la lógica que afecta dinero, contratos o decisiones judiciales pasa por el backend.** El cálculo de una comisión, el estado de un contrato o la generación de un PTAM se ejecutan en Edge Functions o en funciones de base de datos, donde el resultado es el mismo independientemente del cliente que lo pida.
- **El frontend consume una capa de servicios tipada.** Cada módulo tiene un servicio TypeScript (`services/crm.ts`, `services/properties.ts`, etc.) que encapsula las llamadas a Supabase. Los componentes de interfaz no importan el cliente de Supabase directamente. Esto permite cambiar la fuente de datos de un módulo sin reescribir sus pantallas.
- **Contratos de datos versionados.** Los tipos TypeScript se generan desde el esquema (`supabase gen types`). Un cambio de esquema que afecte al frontend se detecta en compilación y en CI (ver sección 14).

### 5.4. Flujo de una operación típica (ejemplo: alquiler con contrato)

1. La corretora registra al propietario y al inquilino en el CRM (módulo CRM) o los reutiliza si ya existen.
2. Registra o selecciona el inmueble (módulo Inmuebles) y lo vincula al propietario.
3. Agenda y registra la visita (módulo Visitas); el estado del inmueble cambia a "en negociación" si corresponde.
4. Realiza la vistoria de entrada con fotos (módulo Vistorias); las fotos van a Storage privado, vinculadas a la vistoria.
5. Genera el contrato desde una plantilla versionada (módulo Contratos/PDF): una Edge Function compone el PDF con los datos reales y lo archiva en Storage.
6. Activa el alquiler (módulo Alquileres): se genera el calendario de cobros mensuales en Finanzas.
7. Cada mes, Finanzas registra el cobro; si hay atraso, se dispara un recordatorio por WhatsApp (con opt-in previo) y el dashboard lo refleja.
8. Al final, la vistoria de salida compara el estado con la de entrada; las reparaciones necesarias se registran (módulo Reparaciones) y se descuentan o cobran según el contrato.
9. La comisión del corretor se calcula en el backend y se registra en Finanzas (módulo Comisiones).
10. Todo el recorrido queda en la auditoría, con fecha, usuario y valores.

Este flujo muestra por qué el modelo de datos es único y compartido: el mismo `property_id`, el mismo `contact_id` y el mismo `contract_id` atraviesan todos los módulos.

---

## 6. Mapa de módulos

### 6.1. Módulos y sus responsabilidades

| # | Módulo | Responsabilidad principal | Datos que posee (tablas propias) | Depende de |
|---|---|---|---|---|
| 1 | **CRM / Contactos** | Contactos (propietarios, inquilinos, compradores, fiadores, proveedores), origen (lead), etapas del embudo, comunicaciones. | `contacts`, `contact_interactions`, `leads` | — (base) |
| 2 | **Inmuebles / Captaciones** | Ficha del inmueble, características, fotos, captación, disponibilidad, precio, publicación. | `properties`, `property_photos`, `property_features` | CRM (propietario) |
| 3 | **Alquileres** | Contratos de alquiler activos, vigencias, reajustes, rescisiones, garantías. | `rentals` (o `contracts` con tipo alquiler) | Inmuebles, Contratos, Finanzas |
| 4 | **Ventas** | Ofertas, negociación, cierre de venta, documentación de la operación. | `sales`, `offers` | Inmuebles, Contratos, Finanzas |
| 5 | **Contratos y PDF** | Plantillas versionadas, generación, firma (registro), aditivos, archivo. | `contract_templates`, `contracts`, `contract_versions` | CRM, Inmuebles, Alquileres, Ventas |
| 6 | **Visitas y agenda** | Agendamiento, confirmación, registro de resultado, recordatorios. | `visits` | Inmuebles, CRM, Corretores |
| 7 | **Vistorias** | Vistoria de entrada/salida, checklist por ambiente, fotos, comparación, informe en PDF. | `inspections`, `inspection_items`, `inspection_photos` | Inmuebles, Alquileres |
| 8 | **Reparaciones e inversiones** | Solicitudes, presupuestos, aprobación, ejecución, costo, comprobantes. | `repairs`, `repair_quotes` | Inmuebles, Alquileres, Finanzas |
| 9 | **Corretores y comisiones** | Equipo, asignación de captaciones/ventas/alquileres, cálculo y pago de comisiones. | `brokers`, `commissions` | CRM, Ventas, Alquileres, Finanzas |
| 10 | **Avalúos / PTAM** | Avalúo con comparables reales, cálculo, informe PTAM en PDF, historial. | `valuations`, `valuation_comparables` | Inmuebles |
| 11 | **Pericia judicial** | Procesos, nombramientos, quesitos, laudo pericial en PDF, plazos. | `expert_cases`, `expert_questions`, `expert_reports` | Avalúos, Contratos |
| 12 | **Finanzas** | Cuentas por recibir/pagar, cobros de alquiler, comisiones, gastos, flujo de caja, informes. | `transactions`, `invoices`, `bank_accounts` | Alquileres, Ventas, Comisiones, Reparaciones |
| 13 | **Portal público** | Listados públicos, ficha pública del inmueble, formulario de contacto. | (lee `properties` publicadas; `portal_inquiries`) | Inmuebles, CRM |
| 14 | **Asistente de IA** | Resúmenes, borradores, búsqueda en datos reales, respuestas a preguntas sobre la cartera. | `ai_conversations`, `ai_audit` | Todos (solo lectura, con RLS) |
| 15 | **WhatsApp** | Envío de plantillas, recepción de mensajes, conversación vinculada al contacto, opt-in. | `whatsapp_messages`, `whatsapp_templates`, `whatsapp_optins` | CRM, Visitas, Finanzas |
| 16 | **Dashboard y reportes** | Indicadores (ocupación, morosidad, comisiones, captaciones), reportes exportables. | (vistas y agregaciones; sin tablas propias salvo reportes guardados) | Todos |
| 17 | **Administración y SaaS** | Usuarios, roles, empresa (tenant), planes y suscripciones (futuro), configuración. | `companies`, `profiles`, `audit_log` | — (base) |

El esquema exacto de tablas, columnas, tipos y relaciones se define en `docs/modelo-de-datos.md`. Este documento define los módulos y sus dependencias, no el esquema final.

### 6.2. Cómo comparten los datos: una sola fuente de verdad

- **Contactos (`contacts`)** es la única tabla de personas/empresas. Un propietario, un inquilino, un comprador y un fiador son el mismo tipo de registro con roles distintos (un contacto puede tener varios roles). Los módulos nunca crean su propia copia de un contacto.
- **Inmuebles (`properties`)** es la única tabla de inmuebles. El portal público, las visitas, los contratos y los avalúos leen el mismo registro; el estado del inmueble (`disponible`, `en negociación`, `alquilado`, `vendido`, `inactivo`) lo actualiza el módulo que ejecuta la transición, y todos los demás lo ven inmediatamente.
- **Contratos (`contracts`)** es el único registro contractual. Alquileres, ventas, vistorias y finanzas referencian el contrato por su `id`; no duplican sus cláusulas ni sus valores.
- **Transacciones (`transactions`)** es el único libro financiero. Cobros de alquiler, comisiones, reparaciones y gastos son transacciones con un tipo y una referencia al origen. El saldo y la morosidad se calculan desde esta tabla, no desde resúmenes paralelos.
- **Referencias por `id`, nunca por texto libre.** Un contrato referencia `property_id` y `tenant_id`; una visita referencia `property_id` y `contact_id`. Si cambia el nombre de un contacto, ningún contrato queda desactualizado.
- **Estados con máquina de estados explícita.** Cada entidad con ciclo de vida (inmueble, contrato, visita, reparación, avalúo, proceso pericial, transacción) tiene estados definidos y transiciones permitidas documentadas en el modelo de datos. Las transiciones inválidas se rechazan en la base de datos (restricciones o triggers), no solo en la interfaz.

### 6.3. Orden de construcción (resumen)

El orden detallado, con criterios de aceptación por etapa, está en `docs/plan-de-ejecucion.md`. A nivel de arquitectura, el orden responde a las dependencias:

1. Base: autenticación, perfiles, empresa, auditoría, contactos, inmuebles.
2. Operación diaria: visitas, alquileres, contratos/PDF, finanzas básicas.
3. Documentos y campo: vistorias, reparaciones, comisiones.
4. Valoración: avalúos/PTAM, pericia judicial.
5. Comunicación y público: WhatsApp, portal público, dashboard.
6. Inteligencia y escala: asistente de IA, SaaS multi-tenancy.

Ningún módulo se construye sobre datos simulados: cada etapa trabaja con datos reales creados en las etapas anteriores o con datos de prueba marcados explícitamente.

---

## 7. Capa de datos

### 7.1. PostgreSQL vía Supabase

- **Motor:** PostgreSQL gestionado por Supabase. Todas las tablas usan claves primarias `uuid` (generadas con `gen_random_uuid()`), claves foráneas con acciones explícitas (`ON DELETE RESTRICT` por defecto en datos de negocio; `CASCADE` solo donde la eliminación en cascada sea semánticamente correcta, por ejemplo fotos de un inmueble eliminado) y restricciones `CHECK` para valores enumerados y rangos.
- **Tipos:** `timestamptz` para todas las fechas/horas (la zona horaria de exhibición es America/Campo_Grande; el almacenamiento es UTC). Dinero en `numeric(12,2)` con moneda (`BRL` por defecto; la moneda es un campo, no una suposición). Texto con `text` y validación en aplicación y base de datos.
- **Índices:** índices en todas las claves foráneas usadas en filtros frecuentes (`company_id`, `property_id`, `contact_id`, `status`, fechas de vencimiento) y búsqueda de texto (`pg_trgm` o `tsvector`) para contactos e inmuebles. Los índices se revisan con `EXPLAIN` antes de considerar el rendimiento "suficiente".
- **Funciones y triggers:** para reglas que deben cumplirse siempre, incluso si un cliente futuro no las implementa: por ejemplo, impedir que un inmueble tenga dos alquileres activos, impedir borrar un contrato con transacciones, y mantener `updated_at` actualizado. La lógica de negocio compleja vive en Edge Functions; las reglas de integridad viven en la base de datos.

### 7.2. Estrategia de migraciones

- **Migraciones versionadas con Supabase CLI.** Cada cambio de esquema es un archivo de migración numerado (`supabase/migrations/YYYYMMDDHHMMSS_descripcion.sql`), versionado en Git, revisado como código. Nunca se modifica el esquema desde el panel web en producción sin su migración correspondiente.
- **Un solo camino para cambiar el esquema.** Desarrollo local (`supabase start`) → migración → revisión → aplicación en staging → aplicación en producción (`supabase db push`). No hay cambios manuales en producción.
- **Migraciones reversibles cuando sea posible.** Las migraciones destructivas (eliminar una columna o tabla) requieren: (a) justificación escrita, (b) respaldo previo, (c) una migración de reversión o un plan de restauración documentado. En v1, las columnas se marcan como obsoletas antes de eliminarse.
- **Datos de prueba (seed) separados.** Los datos de prueba viven en `supabase/seed.sql` y solo se aplican en desarrollo. Producción nace vacía, salvo la empresa inicial, el usuario administrador y las plantillas de contrato base, creadas por un script de inicialización documentado y revisado.
- **Tipos generados.** Después de cada migración, se regeneran los tipos TypeScript (`supabase gen types typescript`) y se confirma que el frontend compila. CI falla si los tipos están desactualizados (ver sección 14).

### 7.3. RLS como límite de tenancy

Row Level Security es el mecanismo que garantiza que una empresa (y un usuario) solo vea sus datos:

- **RLS activado en todas las tablas de negocio, sin excepción.** Una tabla nueva sin RLS no llega a producción: CI incluye una verificación que lista las tablas sin RLS activado y falla si hay alguna.
- **Cada tabla de tenant lleva `company_id`.** Es la columna que define a qué empresa pertenece el registro. Las políticas RLS comparan `company_id` con la empresa del usuario autenticado (obtenida de su perfil, ver sección 8).
- **Políticas por operación.** `SELECT`, `INSERT`, `UPDATE` y `DELETE` tienen políticas separadas y mínimas: un corretor puede crear visitas, pero no borrar contratos; un usuario financiero puede registrar pagos, pero no editar avalúos. Ver sección 8.
- **El portal público es la excepción controlada.** Las lecturas públicas de inmuebles usan una política específica que solo expone inmuebles con `is_published = true` y solo las columnas públicas (ver sección 11). Los documentos y datos de propietarios nunca son legibles por esa política.
- **El rol `service_role` no pasa por RLS.** Por eso su clave nunca sale del servidor (Edge Functions y trabajos de mantenimiento) y cada uso queda registrado en auditoría. Las Edge Functions que usan `service_role` re-aplican manualmente las verificaciones de empresa y rol que RLS haría por ellas.
- **Pruebas de RLS.** Las pruebas incluyen casos que intentan leer, modificar o borrar datos de otra empresa y de otro rol, y verifican que la base de datos los rechaza. Una prueba de RLS que no existe es un riesgo no cubierto.

---

## 8. Autenticación y roles

### 8.1. Supabase Auth

- **Proveedor:** Supabase Auth con correo electrónico y contraseña como método principal. MFA (TOTP) disponible y **obligatorio para el rol admin** en producción.
- **Sesiones:** tokens JWT de corta duración con renovación automática; cierre de sesión en todos los dispositivos disponible desde el perfil; expiración de sesión por inactividad configurable (por defecto, 8 horas en la SPA de gestión).
- **Recuperación de contraseña:** por correo, con enlace de un solo uso y expiración corta. Nunca se envían contraseñas por correo ni por WhatsApp.
- **Sin cuentas compartidas.** Cada persona tiene su propio usuario. Compartir una cuenta rompe la auditoría (no se sabe quién hizo qué) y está prohibido por la política de uso.
- **Creación de usuarios:** solo un admin crea cuentas de su empresa e invita por correo. No hay registro público abierto en la SPA de gestión (el portal público no crea cuentas de gestión).

### 8.2. Tabla de perfiles y empresa

- **`profiles`:** un registro por usuario de Auth (`id` = `auth.users.id`), con nombre, `company_id`, `role` y estado (activo/suspendido). El perfil se crea por trigger al registrarse el usuario o por el admin que lo invita; nunca lo crea el propio usuario con rol auto-asignado.
- **`companies`:** la empresa (tenant). En v1 existe una sola empresa activa; la tabla existe desde el inicio para que el multi-tenancy no exija una migración posterior.
- **El rol vive en la base de datos, no en el token.** Las políticas RLS leen el rol desde `profiles` (mediante una función `SECURITY DEFINER` que evita recursión de RLS). Si cambia el rol de un usuario, el cambio aplica en su siguiente petición, sin necesidad de reemitir tokens.

### 8.3. Roles y privilegios mínimos

| Rol | Alcance | Puede | No puede |
|---|---|---|---|
| **admin** | Toda la empresa | Gestionar usuarios y roles, configuración, plantillas, ver todo, exportar, gestionar suscripciones (futuro). | Borrar registros con historia financiera o judicial sin justificación registrada; actuar como otro usuario. |
| **broker** (corretor) | Sus captaciones y operaciones asignadas + lectura de la cartera publicada | Crear/editar contactos e inmuebles asignados, agendar visitas, registrar vistorias, crear borradores de contrato, ver sus comisiones. | Ver finanzas completas de la empresa, editar avalúos de otros, borrar contratos, gestionar usuarios. |
| **appraiser** (avaliador / perito) | Avalúos y pericias asignados | Crear y editar avalúos y laudos asignados, registrar comparables, generar PTAM y laudos en PDF. | Modificar contratos o finanzas, ver datos de clientes fuera de sus casos. |
| **finance** (financeiro) | Finanzas y cobros | Registrar cobros/pagos, conciliar, emitir informes financieros, gestionar cuentas por recibir/pagar. | Editar contratos, avalúos o laudos; borrar transacciones (solo estornar con registro). |
| **viewer** (solo lectura) | Lectura | Consultar inmuebles, contactos, contratos y dashboard según su asignación. | Crear, editar o borrar nada; exportar datos personales (ver sección 12). |

**Principios de autorización:**

- **Mínimo privilegio.** Cada rol tiene exactamente los permisos que necesita. Cuando un permiso no está claro, se niega y se revisa a petición.
- **Asignación explícita.** Un corretor ve sus operaciones y la cartera publicada; no ve las operaciones privadas de otro corretor salvo que el admin se las asigne. La visibilidad por defecto es la mínima.
- **Separación de funciones.** Quien genera un avalúo no lo aprueba solo si la política de la empresa exige doble revisión (configurable; en v1, el admin aprueba los PTAM antes de su entrega al cliente). Quien registra un pago no puede borrarlo: solo estornarlo, dejando constancia.
- **Suspensión inmediata.** Al suspender un usuario, sus sesiones dejan de ser válidas y sus permisos se revocan en la siguiente petición. Los registros que creó permanecen, atribuidos a él.

---

## 9. Documentos y generación de PDF

### 9.1. Principio: el servidor genera, el cliente solo descarga

La generación de PDF **nunca** se hace en el navegador con datos sensibles ni con lógica que deba ser confiable: se hace en una Edge Function, con los datos leídos desde la base de datos bajo RLS (o con verificación equivalente cuando usa `service_role`). El frontend pide la generación, espera el resultado y ofrece la descarga; el PDF queda archivado en Storage vinculado a su operación.

Esto garantiza que: (a) el PDF refleja los datos reales del sistema, no lo que el navegador mostraba; (b) la plantilla y la versión quedan registradas; (c) el documento generado es el mismo para cualquier usuario que lo pida.

### 9.2. Enfoque recomendado

Se recomiendan **dos mecanismos complementarios**, no uno solo, porque los documentos tienen naturalezas distintas:

1. **`pdf-lib` (TypeScript, sin renderizador) para documentos estructurados.**
   - **Uso:** contratos a partir de plantillas con campos, aditivos, recibos, informes tabulares (vistoria, flujo de caja).
   - **Por qué:** es una librería TypeScript pura que corre en Deno/Edge Functions sin dependencias nativas ni navegador headless. Permite componer texto, tablas, firmas y marcas, rellenar formularios PDF existentes y firmar digitalmente el flujo (registro de firma, no firma certificada ICP-Brasil en v1 — ver 9.4). Es rápida, predecible y fácil de probar: una prueba genera un PDF y verifica su contenido y su número de páginas.
   - **Limitación:** el diseño visual complejo (maquetación rica, tablas con saltos de página sofisticados) requiere más código manual que un renderizador HTML.

2. **Renderizador headless (HTML → PDF) para documentos con diseño rico.**
   - **Uso:** PTAM, laudo pericial y contratos con maquetación elaborada, cuando la plantilla HTML/CSS lo justifique.
   - **Por qué:** permite diseñar la plantilla en HTML/CSS (conocimiento común, fácil de revisar por la corretora y por un abogado) y convertirla a PDF con fidelidad visual.
   - **Opción concreta:** un servicio de renderizado externo o una función dedicada con Chromium headless. Esta opción **no** corre dentro de una Edge Function estándar de Supabase (limitaciones de binarios y tiempo de ejecución); requiere un servicio aparte (por ejemplo, un contenedor o un proveedor de HTML→PDF). Por eso es la segunda opción, no la primera: se adopta solo si una plantilla concreta lo exige, y su decisión queda registrada como decisión abierta (ver sección 15).
   - **Regla:** si se adopta, el HTML de la plantilla se versiona en el repositorio como las demás plantillas, y el servicio de renderizado no guarda copia de los documentos.

**Decisión para v1:** empezar con `pdf-lib` para todos los documentos. Añadir el renderizador headless solo cuando una plantilla (probablemente el PTAM o el laudo) demuestre necesitarlo. Esta decisión evita infraestructura adicional antes de tener documentos reales que la justifiquen.

### 9.3. Plantillas versionadas

- **Las plantillas viven en el repositorio, no en la base de datos como texto libre.** Cada plantilla (`contrato-alquiler`, `contrato-venta`, `ptam`, `laudo-pericial`, `vistoria-entrada`, `recibo`) tiene: un identificador, una versión semántica (`v1.0.0`), el contenido (texto con marcadores de campos o código de composición con `pdf-lib`) y una fecha de vigencia.
- **Versionado obligatorio.** Generar un documento registra `template_id` + `template_version`. Si la plantilla cambia, los documentos antiguos conservan su versión original; nunca se regenera un documento antiguo con una plantilla nueva sin crear una nueva versión del documento.
- **Aprobación de plantillas.** Solo el admin puede publicar una nueva versión de plantilla. En el caso de contratos, la revisión por un abogado es obligatoria antes de publicar una plantilla nueva o modificada; la revisión queda registrada (quién revisó, cuándo).
- **Campos desde datos reales.** Los marcadores de la plantilla se rellenan exclusivamente con datos de la base de datos. Si falta un dato obligatorio (por ejemplo, el CPF del fiador), la generación se bloquea con un mensaje claro que indica qué falta; nunca se rellena con texto inventado ni con un marcador vacío silencioso.
- **Archivo.** El PDF generado se guarda en Storage (bucket privado `documents`), con metadatos: `contract_id`/`valuation_id`, `template_id`, `template_version`, `generated_by`, `generated_at`, `hash_sha256`. El hash permite verificar después que el archivo no fue alterado.

### 9.4. Firma y validez

- **v1 — registro de firma simple:** el sistema registra quién firmó, cuándo, desde qué usuario autenticado y con qué versión del documento (aceptación registrada). Esto es un registro interno de aceptación, no una firma digital certificada.
- **Firma electrónica certificada (ICP-Brasil) y firma avanzada:** fuera del alcance de v1. Si se requiere, se integra un proveedor de firma electrónica (por ejemplo, Clicksign, DocuSign o equivalente) en una etapa posterior, como un módulo de integración, sin cambiar las plantillas ni el archivo.
- **Ningún documento se considera "firmado" por el hecho de existir en PDF.** El estado de firma es un campo explícito con su fecha y su responsable.

---

## 10. Integración con WhatsApp Business API

### 10.1. Enfoque: Cloud API oficial de Meta

- **Proveedor:** WhatsApp Business Cloud API, la API oficial de Meta. **No se usa WhatsApp Web no oficial, ni automatización de la aplicación de WhatsApp, ni librerías que simulen un cliente.** Esas vías violan los términos de Meta, se bloquean sin aviso y ponen en riesgo el número de la empresa.
- **Cuenta:** se requiere una cuenta de WhatsApp Business con número verificado, asociada a una cuenta de Meta Business (ver decisiones abiertas, sección 15). El número de la API es un número de negocio; no es el número personal de la corretora.
- **Acceso:** las credenciales (token de acceso, ID de número de teléfono, secreto de webhook) se configuran como **secretos de las Edge Functions / variables de entorno**, nunca en el código ni en el repositorio (ver sección 12).
- **Arquitectura:** una Edge Function (`whatsapp-webhook`) recibe los mensajes entrantes y los eventos de entrega/lectura; otra función o la misma, con rutas separadas, envía mensajes. Ambas escriben en las tablas `whatsapp_messages` y actualizan el contacto correspondiente. El frontend nunca llama a la API de Meta directamente.

### 10.2. Puntos de integración

| Flujo | Disparador | Mensaje | Origen de los datos |
|---|---|---|---|
| Confirmación de visita | Visita agendada | Plantilla de confirmación con fecha, hora y dirección | Módulo Visitas |
| Recordatorio de visita | 24 h antes (tarea programada) | Plantilla de recordatorio | Módulo Visitas |
| Recordatorio de pago | Vencimiento próximo / atraso | Plantilla de cobro, con valor y vencimiento reales | Módulo Finanzas |
| Nuevo inmueble compatible | Inmueble publicado que coincide con el interés registrado de un contacto | Plantilla de oferta (solo con opt-in) | CRM + Inmuebles |
| Envío de documento | Contrato o PTAM generado | Plantilla con enlace firmado al PDF (expiración corta) | Contratos / Avalúos |
| Respuesta a mensaje entrante | Cliente escribe | Respuesta humana desde la plataforma, o respuesta asistida por IA solo como borrador (ver sección 11/10.4) | WhatsApp |
| Notificación interna | Evento relevante (pago recibido, visita confirmada) | Mensaje interno al equipo (opcional, configurable) | Cualquier módulo |

### 10.3. Plantillas de mensajes (templates)

- **Solo plantillas aprobadas por Meta** para mensajes iniciados por la empresa (fuera de la ventana de 24 horas de atención al cliente). Cada plantilla tiene nombre, idioma (`es` o `pt_BR` según el contacto — la interfaz es en español, pero el cliente puede preferir portugués; el idioma del mensaje es un campo del contacto) y variables.
- **Las plantillas se versionan y se aprueban antes de usarse.** Un mensaje que no corresponde a una plantilla aprobada no se envía; el sistema lo rechaza y lo registra.
- **Sin spam masivo.** No hay envíos masivos ni listas de difusión desde la plataforma en v1. Cada envío tiene un destinatario, un motivo y una operación vinculada. Los envíos se limitan por contacto y por día (límite configurable; por defecto, máximo 3 mensajes iniciados por la empresa por contacto y por día, salvo cobros vencidos con autorización del admin).

### 10.4. Opt-in, registro y límites

- **Opt-in explícito y registrado.** Antes de enviar mensajes de marketing u ofertas, el contacto debe haber aceptado recibir mensajes por WhatsApp. El opt-in se registra con fecha, medio (formulario, mensaje, presencial) y texto aceptado, en `whatsapp_optins`. Los mensajes transaccionales (confirmación de visita que el cliente pidió, recibo de pago) no requieren opt-in de marketing, pero sí requieren que el número sea el del contacto y que exista una relación activa.
- **Opt-out inmediato.** Si el cliente pide no recibir más mensajes ("no me escriban", "remover", o equivalente), el sistema marca el opt-out, deja de enviar mensajes iniciados por la empresa y lo registra. El opt-out se respeta en todas las plantillas.
- **Registro completo (logging).** Cada mensaje enviado y recibido queda en `whatsapp_messages`: dirección, plantilla usada, variables, estado (enviado/entregado/leído/fallido), `message_id` de Meta, fecha y usuario que lo originó. Este registro es la evidencia ante disputas ("¿se le avisó del vencimiento?") y ante auditorías LGPD.
- **Sin contenido sensible por WhatsApp salvo que sea necesario.** No se envían por WhatsApp documentos con datos sensibles completos (por ejemplo, CPF o datos bancarios) salvo que el flujo lo exija y el cliente lo haya pedido; en ese caso, se envía un enlace firmado de corta duración, no el documento en el mensaje.
- **El asistente de IA no responde solo por WhatsApp en v1.** Puede proponer borradores de respuesta, pero el envío lo aprueba y lo hace una persona. Ver sección 11.

---

## 11. Integración de IA

### 11.1. Principio: asistencia con datos reales, decisión humana

El asistente de IA es una ayuda para la corretora, no un sustituto de su juicio profesional — y mucho menos de su responsabilidad como avaliadora y perita judicial.

- **Solo datos reales.** El asistente consulta exclusivamente los datos de la empresa en PostgreSQL, bajo las mismas reglas RLS que el usuario que hace la pregunta. Si el usuario no puede ver un dato, el asistente tampoco puede usarlo para responderle.
- **Sin hechos inventados.** Si la información no está en el sistema, el asistente dice que no la tiene y propone cómo conseguirla. Nunca inventa comparables, valores de avalúo, fechas de pago, cláusulas contractuales ni datos de clientes. Una respuesta inventada en un avalúo o en un laudo es un riesgo profesional y legal, no un error menor.
- **Aprobación humana para lo importante.** Ninguna acción financiera, contractual o judicial se ejecuta automáticamente desde la IA: redactar es asistir; enviar, firmar, cobrar, valorar o concluir es decidir, y lo decide una persona con un clic explícito.
- **Trazabilidad.** Cada interacción relevante con la IA (pregunta, datos consultados, respuesta, acción propuesta y si fue aprobada o rechazada) queda en `ai_audit`. Esto permite revisar después por qué se propuso algo.

### 11.2. Puntos de integración

| Capacidad | Qué hace | Qué no hace |
|---|---|---|
| Resumen de cartera | Resume el estado de inmuebles, alquileres y morosidad a partir de los datos reales. | No inventa proyecciones ni valores. |
| Borrador de anuncios | Propone el texto de un anuncio a partir de la ficha real del inmueble. | No publica sin aprobación; no inventa características. |
| Borrador de mensajes | Propone respuestas de WhatsApp o correo a partir del contexto del contacto. | No envía sin aprobación humana. |
| Borrador de cláusulas / documentos | Propone texto a partir de la plantilla y los datos; el documento final se genera por el flujo de PDF (sección 9). | No crea el PDF final ni sustituye la revisión legal. |
| Búsqueda en lenguaje natural | Responde preguntas ("¿qué alquileres vencen esta semana?") consultando la base de datos. | No ejecuta cambios; si la pregunta es ambigua, pide aclaración. |
| Apoyo a avalúo | Sugiere comparables candidatos entre los inmuebles registrados, con sus datos reales, para que el avaliador los seleccione. | No fija el valor del avalúo; no inventa comparables. |
| Resumen de conversaciones | Resume el historial de un contacto o de un caso. | No oculta mensajes ni altera el registro. |

### 11.3. Implementación técnica

- **Edge Function como intermediario.** El frontend nunca llama al proveedor de LLM directamente. Una Edge Function (`ai-assistant`) recibe la pregunta, verifica el usuario y su empresa, consulta los datos necesarios (bajo RLS), construye el prompt con esos datos y llama al proveedor.
- **Proveedor por decidir** (ver sección 15). La integración se hace contra una interfaz interna (`AIProvider`) de modo que cambiar de proveedor no obligue a reescribir los módulos que usan la IA. El proveedor y su modelo se configuran por entorno.
- **Claves por entorno, nunca en código.** La clave de API del proveedor se configura como secreto de Supabase / variable de entorno (ver sección 12). No aparece en el repositorio, en el frontend ni en los registros (logs). La rotación de la clave es una operación documentada.
- **Límites y costos.** Cada llamada registra tokens y costo estimado (cuando el proveedor lo informa). Hay límites por usuario y por día, configurables, para evitar costos inesperados. Si el proveedor no responde, el asistente lo indica y no inventa una respuesta.
- **Privacidad.** Solo se envían al proveedor los datos estrictamente necesarios para la pregunta. Nunca se envían lotes completos de la base de datos, ni documentos con datos sensibles salvo que la tarea lo exija y el usuario lo autorice explícitamente en esa acción. Los datos enviados no se usan para entrenar modelos salvo que el contrato con el proveedor lo garantice por escrito (criterio de selección del proveedor, ver sección 15).

---

## 12. Portal público

### 12.1. Alcance

El portal público es la vitrina de la inmobiliaria: cualquier visitante puede ver los inmuebles publicados, filtrar por tipo, barrio, precio y características, ver fotos y la ficha pública, y dejar sus datos para ser contactado. No requiere cuenta.

### 12.2. Reglas

- **Solo lectura pública.** El portal solo lee. No crea, edita ni borra nada salvo el formulario de contacto (`portal_inquiries`), que crea una solicitud de contacto vinculada al inmueble y al futuro registro en CRM (previa revisión humana; no se crea un contacto automáticamente sin validación).
- **Solo inmuebles publicados.** Un inmueble aparece en el portal solo si `is_published = true` y `status = 'disponible'` (o el estado público equivalente). Al alquilarse o venderse, el cambio de estado lo retira del portal automáticamente.
- **Datos públicos mínimos.** La ficha pública muestra: fotos, tipo, barrio/ciudad, área, dormitorios, baños, vagas, precio y descripción. **Nunca** muestra: nombre, teléfono o dirección exacta del propietario; dirección exacta del inmueble (solo barrio y referencia aproximada, salvo que la empresa decida publicar la dirección y lo configure así); documentos, valores de captación, comisiones ni datos de avalúo.
- **Documentos privados nunca públicos.** Los contratos, PTAM, laudos, vistorias y documentos de propietarios no son accesibles desde el portal. Si un cliente debe recibir un documento, se le envía un enlace firmado de corta duración por WhatsApp o correo (ver secciones 9 y 10), no una URL pública permanente.
- **URLs firmadas.** Las fotos públicas se sirven desde un bucket con acceso controlado o con URLs firmadas de larga duración pero revocables; las fotos de documentos internos (vistorias, documentos personales) están en un bucket distinto, privado, y nunca se sirven al portal.
- **Formulario con protección anti-spam.** El formulario de contacto tiene validación, límite de envíos por IP y, si el abuso lo exige, CAPTCHA. Los datos del formulario se guardan como solicitud pendiente; la corretora los revisa antes de convertirlos en contacto de CRM.
- **Rendimiento y SEO básico.** El portal es la única parte que puede necesitar optimización de carga y posicionamiento en el futuro; en v1 se sirve como parte de la SPA con metaetiquetas por inmueble y URLs limpias por inmueble (`/imovel/:slug`). La separación a SSR se decide cuando el tráfico lo justifique (ver 4.2).

---

## 13. Seguridad y LGPD

La plataforma trata datos personales (nombre, teléfono, correo, CPF/RG, dirección, datos bancarios, datos de menores en contratos familiares cuando aplique) y datos sensibles de operaciones judiciales. La seguridad y la LGPD (Lei Geral de Proteção de Dados, Ley n.º 13.709/2018, Brasil) no son un módulo añadido al final: son requisitos de la arquitectura.

### 13.1. Cifrado y transporte

- **En tránsito:** todo el tráfico es HTTPS (TLS 1.2+). Supabase y el hospedaje del frontend lo imponen; no hay endpoints HTTP sin cifrar en producción.
- **En reposo:** cifrado en reposo del proveedor (Supabase/PostgreSQL y Storage). Las copias de seguridad también van cifradas (ver sección 14).
- **Secretos:** claves de API, tokens de WhatsApp, secretos de webhook y claves del LLM se guardan como secretos de Supabase / variables de entorno del entorno correspondiente. Nunca en el repositorio, nunca en el frontend, nunca en capturas de pantalla ni en chats. La rotación de secretos es una operación documentada con responsable y fecha.
- **Contraseñas:** solo Supabase Auth las maneja (hash con bcrypt/equivalente). La aplicación nunca ve ni guarda contraseñas en texto claro.

### 13.2. Datos personales (PII) y LGPD

- **Base legal y finalidad.** Cada dato personal se recoge con una finalidad declarada (gestión de alquiler, venta, avalúo, pericia, contacto comercial) y se usa solo para esa finalidad. El formulario de captación y el portal incluyen el aviso de privacidad y el consentimiento correspondiente.
- **Minimización.** Se recoge solo lo necesario para la operación. No se piden datos que no se van a usar. Los campos sensibles (CPF, RG, datos bancarios) son opcionales hasta que la operación los exige, y su acceso está restringido por rol (por ejemplo, solo admin y finance ven datos bancarios completos; el resto ve valores enmascarados).
- **Acceso por rol y por necesidad.** RLS + roles (sección 8) garantizan que un usuario solo vea los datos personales que su trabajo exige. El acceso a datos sensibles queda registrado en auditoría.
- **Derechos del titular.** El sistema debe poder atender: confirmación de existencia de datos, acceso, corrección, anonimización/bloqueo/eliminación, portabilidad y revocación del consentimiento. La eliminación es un flujo con aprobación del admin (porque puede chocar con obligaciones legales de conservación, por ejemplo documentos fiscales o judiciales) y queda registrada: qué se eliminó, cuándo, por quién y con qué base legal.
- **Retención.** Los datos se conservan mientras dure la relación y el plazo legal aplicable (contratos, documentos fiscales, procesos judiciales), y después se eliminan o anonimizan. Los plazos de retención por tipo de documento se documentan en el modelo de datos y se revisan anualmente.
- **Menores de edad.** Si un contrato involucra a un menor, sus datos se tratan con el consentimiento del responsable legal y con acceso restringido. No se publican datos de menores en el portal.
- **Encargado de datos (DPO/Encarregado).** La empresa debe designar un responsable por la protección de datos (puede ser la propia corretora en v1) y publicar su contacto en el aviso de privacidad. Es una decisión organizativa, no técnica, pero el sistema debe mostrar ese contacto donde corresponda.
- **Registro de tratamiento.** La plataforma mantiene un registro de qué datos personales trata, con qué finalidad y con qué base legal, como apoyo al cumplimiento de la LGPD. Este registro es documentación viva, revisada cuando cambia un módulo.

### 13.3. Auditoría

- **Tabla `audit_log` (append-only).** Cada evento relevante registra: fecha/hora, usuario, empresa, acción (crear/editar/borrar/ver dato sensible/exportar/generar documento/enviar mensaje), entidad y `id` afectado, valores anteriores y nuevos (para ediciones) o resumen. La tabla es de solo inserción: ni siquiera el admin puede editar ni borrar sus registros (solo una operación de retención documentada puede archivarlos).
- **Eventos auditados como mínimo:** inicio de sesión (éxito y fallo), cambio de rol, creación/edición/eliminación de contactos, inmuebles, contratos, avalúos, laudos y transacciones; generación y descarga de PDF; envío de WhatsApp; exportación de datos; acceso a datos sensibles (CPF, datos bancarios); cambios de plantilla; cambios de configuración de seguridad.
- **Alertas.** Intentos repetidos de inicio de sesión fallido, accesos fuera de horario habitual (si se configura) o exportaciones masivas generan una alerta al admin. En v1, la alerta es un registro destacado en el dashboard y un correo al admin.

### 13.4. Otros controles

- **Validación de entradas.** Toda entrada se valida en el cliente (experiencia de usuario) y en el servidor/base de datos (seguridad): tipos, longitudes, formatos (correo, teléfono, CPF con dígito verificador cuando se exija), y rechazo de contenido malicioso. Las consultas usan parámetros; no hay concatenación de SQL con entradas de usuario.
- **Control de sesión.** Expiración por inactividad, cierre en todos los dispositivos, MFA obligatorio para admin. Las sesiones de la SPA no se comparten con el portal público.
- **Control de exportación.** Exportar datos (CSV/Excel/PDF de listados) requiere el permiso correspondiente, queda auditado y, para datos personales, se limita a los campos necesarios. No hay exportación masiva sin registro.
- **Subida de archivos.** Solo tipos permitidos (imágenes, PDF), con límite de tamaño, análisis de tipo real (no solo extensión) y almacenamiento en bucket privado. Nunca se ejecuta un archivo subido.
- **Respuesta a incidentes (básico).** Procedimiento documentado: (1) detectar y contener (revocar la sesión o la clave afectada, suspender el usuario si hace falta); (2) evaluar el alcance (qué datos, cuántos titulares); (3) notificar al admin y, si la LGPD lo exige, a la ANPD y a los titulares afectados en el plazo legal; (4) corregir la causa; (5) registrar el incidente y la lección aprendida. El procedimiento completo se escribe antes del lanzamiento a producción, no después de un incidente.
- **Dependencias.** Las dependencias se auditan regularmente (`npm audit`, actualización de versiones con vulnerabilidades conocidas) y CI falla ante vulnerabilidades críticas sin justificación.

---

## 14. Copias de seguridad (backups) y recuperación

- **PITR (Point-in-Time Recovery) de Supabase.** En el plan que lo incluya, permite restaurar la base de datos a un momento anterior. Es la primera línea de defensa ante una corrupción o un borrado accidental. La disponibilidad de PITR depende del plan contratado; es un criterio de elección del plan (ver sección 15).
- **Volcados programados (`pg_dump`) a almacenamiento independiente.** Además de PITR, un trabajo programado (GitHub Actions o Edge Function programada + almacenamiento externo) realiza un volcado completo de la base de datos con una frecuencia definida: diaria en producción (como mínimo), y lo guarda en un almacenamiento **independiente de Supabase** (por ejemplo, un bucket S3/equivalente con cifrado y control de acceso estricto), con retención definida (por ejemplo, 30 días diarios + 12 mensuales). Un respaldo guardado en el mismo proveedor y en la misma cuenta que el original no protege ante un fallo del proveedor o de la cuenta.
- **Respaldo de Storage.** Los archivos (fotos, documentos, PDFs) se respaldan con la misma frecuencia que la base de datos, o con replicación del bucket si el plan lo permite. Un respaldo de la base de datos sin los archivos es una recuperación incompleta: los registros apuntarían a archivos inexistentes.
- **Prueba de restauración.** Un respaldo no probado no es un respaldo. Cada trimestre (como mínimo), se restaura una copia en un entorno aislado y se verifica: que la restauración completa, que los datos están íntegros (conteos y hashes de muestra), que la aplicación arranca contra la copia y que los archivos referenciados existen. La prueba queda registrada con fecha, responsable y resultado.
- **Procedimiento de restauración documentado.** Pasos, responsables, orden de restauración (base de datos → archivos → verificación → reapertura), y criterios para decidir entre PITR y volcado. El procedimiento se ensaya antes de necesitarlo.
- **Retención y eliminación segura.** Los respaldos antiguos se eliminan según la política de retención, de forma que los datos personales no vivan eternamente en copias olvidadas. La eliminación de respaldos queda registrada.

---

## 15. SaaS multi-tenancy (futuro, diseñado ahora)

La v1 opera con una sola empresa, pero la arquitectura nace preparada para varias. Esto no es un costo extra significativo ahora: es una columna y unas políticas que, si se añaden después, exigirían migrar todos los datos y reescribir todas las consultas.

### 15.1. Diseño

- **`company_id` en cada tabla de tenant.** Todas las tablas de negocio (contactos, inmuebles, contratos, transacciones, mensajes, avalúos, etc.) llevan `company_id` no nulo. Las tablas globales (planes, suscripciones) son la excepción documentada.
- **RLS como límite real.** El aislamiento entre empresas se aplica en la base de datos mediante políticas RLS que comparan `company_id` con la empresa del usuario autenticado. No es solo ocultar datos en la interfaz: una consulta directa a la API con el token de un usuario de la empresa A no puede leer datos de la empresa B, porque la base de datos lo rechaza.
- **Perfiles con empresa única en v1.** Cada usuario pertenece a una sola empresa en v1. El soporte de usuarios multi-empresa (una persona que trabaja en dos inmobiliarias) se diseña como una tabla de membresía (`company_members`) en el futuro, sin cambiar las políticas de datos.
- **Datos compartidos con cuidado.** Las plantillas de contrato base pueden ser globales (compartidas) o por empresa; en v1, cada empresa tiene sus propias plantillas (copiadas de las base al crear la empresa). Los catálogos globales (tipos de inmueble, barrios de Campo Grande) son de solo lectura y no contienen datos de clientes.
- **Aislamiento de archivos.** Los archivos en Storage se guardan bajo prefijos por empresa (`<company_id>/...`) y las políticas de Storage verifican la empresa del solicitante. Una URL firmada de una empresa no sirve para acceder a archivos de otra.
- **Límites por empresa.** Cada empresa tiene límites configurables (usuarios, inmuebles publicados, mensajes de WhatsApp por mes, llamadas de IA por mes) que se aplican en las Edge Functions y se registran. En v1, los límites existen como configuración con valores generosos; su cobro es futuro.

### 15.2. Fuera del alcance de v1 (anotado, no implementado)

- Planes y suscripciones (precios, cobro recurrente, pasarela de pago).
- Registro público de nuevas empresas (onboarding self-service).
- Facturación, impuestos por empresa y panel de administración SaaS global.
- Dominios personalizados por empresa para el portal público.
- Migración de datos entre empresas.

Estos puntos se diseñan cuando la primera empresa (la agencia de Victor) esté operando con la plataforma y se decida abrirla a otras inmobiliarias. Ninguno de ellos debe bloquear la v1, y ninguno debe exigir reescribir el modelo de datos.

---

## 16. Entornos y DevOps

### 16.1. Entornos

| Entorno | Uso | Datos | Despliegue |
|---|---|---|---|
| **Desarrollo (local)** | Desarrollo diario | Datos de prueba (seed) | `supabase start` local + Vite local |
| **Homologación (staging)** | Pruebas antes de producción, revisión de Victor | Copia anonimizada o datos de prueba realistas; nunca datos reales de clientes sin necesidad | Automático desde la rama principal tras CI en verde |
| **Producción** | Uso real de la agencia | Datos reales | Solo por despliegue aprobado (manual o por etiqueta), con respaldo previo |

- **Separación estricta.** Cada entorno tiene su propio proyecto Supabase, sus propias claves y sus propios secretos. Las credenciales de producción nunca se usan en desarrollo ni en staging.
- **Paridad.** Staging reproduce la configuración de producción (mismas migraciones, mismas políticas RLS, mismas Edge Functions) para que una prueba en staging signifique algo.

### 16.2. Control de versiones y CI

- **Repositorio Git (GitHub).** Un solo repositorio para frontend, migraciones, Edge Functions y documentación. Ramas: `main` (producción) y ramas de funcionalidad por etapa/tarea. El nombre del repositorio es una decisión abierta (ver sección 17).
- **GitHub Actions (CI).** En cada pull request y en cada push a `main`:
  1. Instalación de dependencias y compilación TypeScript (frontend y Edge Functions).
  2. Pruebas unitarias (Vitest).
  3. Lint y formato.
  4. Verificación de tipos generados desde el esquema.
  5. Verificación de RLS activado en todas las tablas.
  6. Pruebas e2e (Playwright) de los flujos críticos, contra un entorno de pruebas con datos de prueba.
  7. Auditoría de dependencias.
  8. Si todo está en verde, despliegue a staging; producción solo con aprobación explícita.
- **Sin despliegue directo desde una máquina personal.** Todo despliegue a staging o producción pasa por CI. Esto garantiza que lo desplegado es exactamente lo revisado.

### 16.3. Pruebas

- **Unitarias (Vitest).** Lógica pura: cálculos de comisiones, vencimientos, validaciones (CPF, teléfono), transiciones de estado, composición de datos para PDF. Objetivo: cubrir toda la lógica que afecta dinero, fechas o documentos.
- **Integración.** Edge Functions contra una base de datos de pruebas: generación de PDF con datos reales de prueba, envío de WhatsApp simulado (mock de la API de Meta), consulta de IA con respuestas simuladas.
- **E2E (Playwright).** Flujos críticos con un navegador real: iniciar sesión, crear un contacto y un inmueble, agendar una visita, generar un contrato en PDF, registrar un pago. Las pruebas e2e usan datos de prueba y un usuario de pruebas; nunca tocan producción.
- **Pruebas de RLS y permisos.** Casos que intentan acceder a datos de otra empresa o con un rol sin permiso, y verifican el rechazo (ver 7.3).
- **Pruebas de restauración.** Ver sección 14.

### 16.4. Observabilidad

- **Registros (logs).** Las Edge Functions registran eventos estructurados (qué, quién, cuándo, resultado, duración). Los registros no contienen datos personales ni secretos. Retención mínima de 30 días.
- **Errores.** Los errores de frontend y de Edge Functions se reportan a un servicio de seguimiento de errores (por ejemplo, Sentry o equivalente, por decidir) con contexto suficiente para reproducirlos, sin datos personales.
- **Métricas.** Disponibilidad, latencia de las operaciones principales, número de documentos generados, mensajes enviados, errores por módulo. El dashboard interno de operaciones muestra estas métricas al admin.
- **Alertas.** Caída del servicio, tasa de errores elevada, fallos de envío de WhatsApp o de generación de PDF, y respaldo fallido generan una alerta al admin (correo y, si se configura, mensaje interno).

---

## 17. Decisiones abiertas y riesgos

Estas decisiones las debe tomar Victor (o confirmar con quien corresponda) antes de que las etapas de implementación las necesiten. Ninguna de ellas bloquea el diseño, pero varias bloquean la implementación.

### 17.1. Decisiones que debe tomar Victor

| # | Decisión | Opciones / contexto | Necesaria antes de | Impacto si no se decide |
|---|---|---|---|---|
| 1 | **Nombre del proyecto / agencia** | Victor escribió "Corretora-Mariel-Lopez-pública" como posible nombre de proyecto/agencia. **Está por confirmar.** Puede ser el nombre comercial de la agencia, el nombre del repositorio o ambos, y puede llevar o no el sufijo "-pública". | Creación del repositorio y del proyecto Supabase (Etapa 2) | No se puede crear el repositorio ni el proyecto con el nombre definitivo; se trabajaría con un nombre temporal y habría que renombrar. |
| 2 | **Creación del proyecto Supabase** | Crear el proyecto (región más cercana: Sudamérica, p. ej. São Paulo), elegir el plan (gratuito para desarrollo; plan con PITR para producción — ver 14) y quién es el propietario de la cuenta. | Etapa 2 (base de datos y autenticación) | Sin proyecto no hay base de datos ni autenticación real. |
| 3 | **Nombre del repositorio GitHub** | Derivado de la decisión 1, o un nombre técnico (p. ej. `plataforma-inmobiliaria`). | Etapa 2 | Sin repositorio no hay CI ni despliegue. |
| 4 | **Dominio** | Dominio para el portal público y la aplicación (p. ej. el dominio de la agencia). Registrarlo o confirmar el existente. | Publicación del portal (etapa correspondiente) | El portal y la app vivirían en subdominios temporales. |
| 5 | **Cuenta de WhatsApp Business** | Crear/verificar la cuenta de Meta Business, el número de teléfono comercial y la aprobación de las plantillas de mensajes. | Módulo WhatsApp | Sin cuenta no hay envío ni recepción real de WhatsApp. |
| 6 | **Proveedor de LLM e IA** | Elegir el proveedor (p. ej. OpenAI, Anthropic, Google u otro) con criterios: costo, privacidad (no entrenamiento con los datos), disponibilidad en la región, idioma español/portugués. | Módulo de asistente de IA | Sin proveedor no hay asistente; el resto de la plataforma funciona igual. |
| 7 | **Proveedor de correo transaccional** | Para recuperación de contraseña (lo cubre Supabase), notificaciones y alertas. Puede ser el correo de Supabase en v1 o un proveedor dedicado. | Notificaciones por correo | Sin él, las notificaciones por correo no salen. |
| 8 | **Plan de Supabase para producción** | Gratuito vs. pago (PITR, respaldo, límites de almacenamiento y de Edge Functions). | Paso a producción | Sin PITR, la recuperación ante un borrado depende solo de los volcados programados. |
| 9 | **Hospedaje del frontend** | Vercel (recomendado por simplicidad) u otro hospedaje estático. | Primer despliegue de staging | Sin hospedaje no hay URL de pruebas. |
| 10 | **Responsable de datos (LGPD)** | Designar al encargado de protección de datos y publicar su contacto. | Lanzamiento a producción | Sin responsable, el aviso de privacidad está incompleto. |
| 11 | **Revisión legal de plantillas de contrato** | Abogado que revise las plantillas de contrato, PTAM y laudo antes de su publicación. | Módulo de contratos/PDF | Sin revisión, las plantillas no deben usarse con clientes reales. |
| 12 | **Renderizador headless para PDF** | Solo si una plantilla (PTAM/laudo) lo exige (ver 9.2). | Módulo de avalúos/pericia, si aplica | Sin él, los documentos se generan con `pdf-lib`; el diseño es más simple. |

### 17.2. Riesgos

| Riesgo | Probabilidad | Impacto | Mitigación |
|---|---|---|---|
| Pérdida o filtración de datos personales (LGPD) | Media | Alto (legal, reputacional) | RLS en todas las tablas, roles mínimos, auditoría, URLs firmadas, formación del equipo, procedimiento de incidentes (sección 13). |
| Dependencia de Supabase / Meta / proveedor de LLM (cambios de precios, límites o condiciones) | Media | Medio | PostgreSQL estándar (migrable), interfaz interna para el LLM, WhatsApp por API oficial (sin atajos), volcados independientes (sección 14). |
| Plantillas de contrato o PTAM sin revisión legal | Media | Alto | Bloqueo: ninguna plantilla se publica sin revisión registrada (sección 9.3). |
| La IA inventa un dato en un avalúo, contrato o laudo | Media | Alto | Solo datos reales, aprobación humana obligatoria, auditoría de IA, bloqueo de generación sin comparables reales (sección 11). |
| Bloqueo de la cuenta de WhatsApp por uso indebido | Baja (si se siguen las reglas) | Alto | Solo Cloud API oficial, solo plantillas aprobadas, opt-in/opt-out, sin envíos masivos, límites por contacto (sección 10). |
| Borrado accidental de datos sin respaldo probado | Baja | Alto | PITR + volcados independientes + prueba trimestral de restauración (sección 14). |
| Alcance creciente ("una función más") que retrasa la v1 | Alta | Medio | Principio 10 (lo simple primero), plan por etapas con criterios de aceptación (`docs/plan-de-ejecucion.md`), ninguna función fuera del plan entra sin aprobar su etapa. |
| Un solo responsable (Victor) para decisiones, revisión y uso | Alta | Medio | Decisiones abiertas listadas con fecha límite por etapa; documentación que permite que otra persona continúe el trabajo. |
| Rendimiento del portal si crece el tráfico | Baja en v1 | Bajo | Índices, caché en el portal cuando se justifique, separación a SSR evaluada por datos reales (secciones 4.2 y 12). |

### 17.3. Supuestos

- La interfaz es en español; los documentos legales (contratos, PTAM, laudos) se redactan en portugués, por ser Brasil la jurisdicción, salvo indicación contraria del abogado revisor. Los mensajes de WhatsApp usan el idioma preferido de cada contacto.
- La moneda es el real brasileño (BRL) por defecto.
- La zona horaria de exhibición es America/Campo_Grande; el almacenamiento es UTC.
- La v1 tiene una sola empresa, un solo idioma de interfaz y los flujos esenciales. Todo lo demás es futuro diseñado, no implementado.
- No se inventan datos de clientes, de mercado, de precios ni legales en este documento ni en la implementación. Los valores de ejemplo, si aparecen en la documentación de etapas posteriores, se marcan como ejemplos.
- No hay secretos, claves ni contraseñas en este documento ni en el repositorio. Las credenciales se configuran por entorno, por los responsables designados.

---

## 18. Glosario

| Término | Significado |
|---|---|
| **Captación** | Registro de un inmueble por la inmobiliaria para su alquiler o venta, con autorización del propietario. |
| **PTAM** | Parecer Técnico de Avaliação Mercadológica: informe técnico con el valor de mercado de un inmueble, basado en comparables reales. |
| **Pericia judicial / laudo** | Trabajo del perito judicial nombrado por el juez: análisis técnico y laudo (informe) presentado al proceso. |
| **Vistoria** | Inspección documentada del estado de un inmueble (entrada o salida de un alquiler), con checklist y fotos. |
| **RLS** | Row Level Security: mecanismo de PostgreSQL que filtra las filas que cada usuario puede ver o modificar, según políticas. |
| **Edge Function** | Función de servidor pequeña, desplegada en Supabase, que ejecuta lógica (PDF, WhatsApp, IA) sin un servidor propio. |
| **PostgREST** | API REST generada automáticamente por Supabase a partir del esquema de PostgreSQL. |
| **PITR** | Point-in-Time Recovery: restauración de la base de datos a un momento anterior. |
| **Opt-in / opt-out** | Aceptación / revocación explícita del contacto para recibir mensajes por WhatsApp. |
| **Tenant / multi-tenancy** | Empresa cliente dentro de una plataforma SaaS; multi-tenancy es servir a varias empresas con aislamiento de datos entre ellas. |
| **LGPD** | Lei Geral de Proteção de Dados (Ley n.º 13.709/2018, Brasil). |
| **SPA** | Single Page Application: aplicación web de una sola página (React, en este proyecto). |

---

*Fin del documento de arquitectura — Etapa 1. Los documentos compañeros son `docs/modelo-de-datos.md` y `docs/plan-de-ejecucion.md`.*
