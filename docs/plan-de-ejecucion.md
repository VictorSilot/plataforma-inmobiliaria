# Plan de Ejecución — Plataforma Inmobiliaria Inteligente

**Proyecto:** Plataforma Inmobiliaria Inteligente — aplicación real para una pequeña inmobiliaria en Campo Grande, MS, Brasil.
**Usuarios:** interfaz en español; datos y documentos en portugués cuando la normativa brasileña lo exija.
**Stack:** React + TypeScript (Vite) en el frontend; Supabase (PostgreSQL + Auth + Storage) en el backend.
**Documentos relacionados:** `docs/arquitectura.md`, `docs/modelo-de-datos.md`, `db/migrations/001_schema_inicial.sql` (Etapa 1).
**Idioma de este documento:** español.

---

## 1. Cómo se ejecuta este proyecto

### 1.1 Regla de las 15 etapas

El proyecto se construye en **15 etapas, una a la vez**. Ninguna etapa comienza sin la autorización expresa de Victor después de cerrar la anterior.

### 1.2 Regla de puerta de etapa (stage-gate)

Al final de **cada etapa**, antes de pedir autorización para avanzar, se debe:

1. **Mostrar lo construido:** qué pantallas, funciones y tablas existen realmente.
2. **Mostrar lo que funciona de verdad:** demostración con datos de prueba (nunca datos reales de clientes).
3. **Mostrar las tablas y relaciones:** qué se creó o cambió en la base de datos y cómo se relaciona con lo anterior.
4. **Ejecutar las pruebas** definidas en la sección de validaciones de la etapa y presentar el resultado (qué pasó, qué falló).
5. **Corregir los errores** encontrados antes de pedir autorización; si un error no se puede corregir, se declara como tal.
6. **Explicar qué falta:** qué quedó pendiente, qué se pospuso y por qué.
7. **Esperar la autorización de Victor** para iniciar la etapa siguiente.

No se avanza por calendario: se avanza por autorización. Una etapa no se considera terminada porque se escribió el código, sino porque pasó la puerta de etapa.

### 1.3 Enfoque de plazos

No se fijan fechas de calendario en este plan. Cada etapa tiene un **esfuerzo relativo estimado** (S = pequeño, M = mediano, L = grande) y una **secuencia obligatoria**: una etapa depende de las anteriores indicadas en su ficha. El esfuerzo total es orientativo y se revisa al cerrar cada etapa, porque lo aprendido en una etapa puede cambiar la estimación de las siguientes.

| Etapa | Esfuerzo relativo |
|---|---|
| 1. Arquitectura y base de datos | M |
| 2. Autenticación, usuarios, empresas y seguridad | M |
| 3. CRM y gestión de clientes | M |
| 4. Inmuebles y captaciones | L |
| 5. Corredores y visitas | M |
| 6. Contratos y documentos automáticos | L |
| 7. Alquileres, cobros, recibos y liquidaciones | L |
| 8. Vistorias de entrada y salida | M |
| 9. Reparaciones, inversiones y reembolsos | M |
| 10. Evaluaciones inmobiliarias y PTAM | L |
| 11. Pericias judiciales | M |
| 12. Finanzas y administración | L |
| 13. Portal público | M |
| 14. Inteligencia artificial y WhatsApp | L |
| 15. Seguridad avanzada, auditoría, backups y pruebas finales | L |

**Orden de trabajo recomendado dentro de cada etapa:** (1) migración/base de datos, (2) lógica y servicios, (3) interfaz, (4) pruebas, (5) puerta de etapa.

### 1.4 Reglas generales para todas las etapas

- **Nada de datos inventados:** no se crean clientes, inmuebles, valores de mercado, cláusulas legales ni porcentajes ficticios. Los datos de prueba se marcan claramente como de prueba y se crean solo con valores que Victor apruebe o que sean evidentes ejemplos genéricos.
- **Nada de secretos en el código ni en los documentos:** claves, tokens y contraseñas van solo en variables de entorno locales o en el panel de Supabase. Nunca se escriben en archivos del repositorio ni en este plan.
- **Multi-tenancy desde el diseño, no como parche:** desde la Etapa 1, cada tabla de negocio lleva su referencia a la empresa (`empresa_id`) y las políticas de seguridad (RLS) la respetan. El SaaS multi-empresa completo se activa como producto en el futuro; la Etapa 1 solo deja la base preparada.
- **LGPD desde el diseño:** datos personales mínimos, consentimiento registrado, acceso por rol, y eliminación/anonymización prevista desde la Etapa 2.
- **Idioma:** interfaz en español. Documentos legales y recibos en portugués cuando la ley brasileña lo requiera; esa decisión se confirma con Victor en la Etapa 6.
- **Control de versiones:** cada etapa se entrega en una rama o con commits separados y etiquetados por etapa, para poder volver atrás sin perder trabajo.

---

## 2. Fichas de las 15 etapas

### ETAPA 1 — Arquitectura, planificación y diseño de base de datos

**Objetivo:** dejar definida y documentada la arquitectura completa y el modelo de datos antes de escribir código de aplicación, para que las 14 etapas siguientes construyan sobre una base estable.

**Entregables concretos:**
- `docs/arquitectura.md`: visión general, módulos, stack, decisiones de arquitectura, estructura de carpetas, estrategia de seguridad, backups y multi-tenancy.
- `docs/modelo-de-datos.md`: entidades, atributos, relaciones, reglas de negocio y diagrama entidad-relación (en texto o imagen generada a partir del esquema).
- `docs/plan-de-ejecucion.md`: este documento.
- `db/migrations/001_schema_inicial.sql`: esquema inicial — empresas, usuarios/perfiles, roles, clientes, inmuebles, captaciones, corredores, visitas, contratos, alquileres, vistorias, reparaciones, evaluaciones, pericias, finanzas — con claves primarias y foráneas, índices, restricciones y políticas RLS base por empresa.
- `scaffold/README.md`: descripción del andamiaje del proyecto sobre el que arranca la Etapa 2 (sin código creado todavía).

**Dependencias:** ninguna. Es la primera etapa.

**Validaciones y pruebas antes de avanzar:**
- La migración se aplica limpiamente sobre un proyecto Supabase vacío, sin errores.
- Se verifica que todas las tablas del modelo de datos existan y que las claves foráneas apunten a las tablas correctas.
- Se verifica que las políticas RLS impidan que un usuario de una empresa vea datos de otra empresa (prueba con dos empresas de prueba).
- Se revisa que el documento de arquitectura y el esquema SQL coincidan (mismos nombres de tablas y columnas).
- **Criterio de aceptación:** migración aplicada sin errores, RLS verificada con dos empresas de prueba, y los tres documentos revisados por Victor.

**Explícitamente NO incluido:** código de la aplicación, autenticación real, ninguna pantalla, ningún despliegue.

**Qué se necesita de Victor:**
- Confirmar el nombre del proyecto/agencia (ver registro de decisiones, punto 1).
- Confirmar que la interfaz será en español (ya acordado en el contexto del proyecto).
- Decidir si crea ahora el proyecto de Supabase o si se crea en la Etapa 2 (ver registro de decisiones, punto 2).

---

### ETAPA 2 — Autenticación, usuarios, empresas y seguridad

**Objetivo:** que solo usuarios autorizados entren a la plataforma, cada uno con su rol y dentro de su empresa, con la base de seguridad LGPD funcionando.

**Entregables concretos:**
- **Funciones:** registro e inicio de sesión con Supabase Auth (correo y contraseña); cierre de sesión; recuperación de contraseña; creación y edición de empresas; invitación de usuarios a una empresa; asignación de roles (administrador, corredor, asistente, financiero, perito — roles exactos a confirmar con Victor); bloqueo de acceso entre empresas.
- **Tablas/migraciones:** `002_usuarios_empresas_roles.sql` — perfiles de usuario vinculados a `auth.users`, membresías usuario-empresa, roles y permisos.
- **Pantallas:** inicio de sesión, recuperación de contraseña, registro de empresa, gestión de usuarios y roles, perfil del usuario.

**Dependencias:** Etapa 1 (esquema base, RLS y `empresa_id`).

**Validaciones y pruebas antes de avanzar:**
- Un usuario puede registrarse, iniciar sesión y cerrar sesión.
- Un usuario sin empresa no ve ningún dato de negocio.
- Un usuario de la empresa A no puede leer ni modificar datos de la empresa B, ni por interfaz ni por consulta directa a la base de datos.
- Un rol sin permiso (por ejemplo, asistente) no puede acceder a funciones de administrador.
- La recuperación de contraseña funciona con un correo de prueba.
- **Criterio de aceptación:** todos los casos anteriores pasan; ningún usuario ve datos de otra empresa.

**Explícitamente NO incluido:** CRM, inmuebles, contratos ni ninguna función de negocio; inicio de sesión con Google u otros proveedores (posponer salvo decisión de Victor); multi-tenancy SaaS como producto (solo aislamiento entre empresas).

**Qué se necesita de Victor:**
- Crear el proyecto de Supabase (si no se creó en la Etapa 1) y entregar solo la URL y la clave anónima como variables de entorno (nunca por chat en texto plano salvo por el canal seguro acordado).
- Crear el repositorio de GitHub (ver registro de decisiones, punto 3).
- Confirmar la lista final de roles y qué puede hacer cada rol.

---

### ETAPA 3 — CRM y gestión de clientes

**Objetivo:** registrar y seguir a propietarios, inquilinos, compradores, vendedores e interesados, con historial de contacto y consentimiento LGPD.

**Entregables concretos:**
- **Funciones:** alta, edición y baja (o anonimización) de clientes; tipos de cliente; búsqueda y filtros; historial de interacciones (llamadas, mensajes, reuniones); registro de consentimiento LGPD y su revocación; importación básica de contactos (solo si Victor lo pide; si no, queda fuera).
- **Tablas/migraciones:** `003_crm_clientes.sql` — clientes, interacciones, consentimientos.
- **Pantallas:** lista de clientes, ficha de cliente con historial, formulario de alta/edición, vista de consentimientos.

**Dependencias:** Etapas 1 y 2 (empresas, usuarios y RLS).

**Validaciones y pruebas antes de avanzar:**
- Crear, editar y buscar un cliente de prueba funciona y respeta la empresa del usuario.
- El historial de interacciones se guarda y se muestra en orden cronológico.
- Revocar el consentimiento queda registrado con fecha y usuario.
- Anonimizar un cliente oculta sus datos personales sin romper los registros vinculados (contratos, visitas) que deben conservarse.
- **Criterio de aceptación:** flujo completo de cliente (alta → interacción → consentimiento → anonimización) funciona sin errores.

**Explícitamente NO incluido:** envío de mensajes automáticos (Etapa 14); scoring o clasificación automática de clientes (Etapa 14); integración con WhatsApp (Etapa 14).

**Qué se necesita de Victor:**
- Confirmar los tipos de cliente que usa (propietario, inquilino, comprador, vendedor, interesado, fiador, otros).
- Confirmar qué datos pide de cada cliente y cuáles son obligatorios (sin inventar exigencias legales).
- Confirmar el texto de consentimiento LGPD que quiere usar (lo aporta él o su asesor; no se redacta aquí un texto legal).

---

### ETAPA 4 — Gestión de inmuebles y captaciones

**Objetivo:** registrar inmuebles y captaciones con fotos, características, valores y estado, listos para alquilar, vender, visitar y evaluar.

**Entregables concretos:**
- **Funciones:** alta y edición de inmuebles; tipos (casa, apartamento, terreno, local comercial, etc.); características y comodidades; fotos con subida a Supabase Storage; valores de alquiler y de venta; estado (disponible, alquilado, vendido, en captación, inactivo); captaciones vinculadas a propietario y corredor captador; búsqueda y filtros avanzados.
- **Tablas/migraciones:** `004_inmuebles_captaciones.sql` — inmuebles, fotos, características, captaciones.
- **Pantallas:** lista de inmuebles con filtros, ficha de inmueble con galería de fotos, formulario de alta/edición, lista de captaciones.

**Dependencias:** Etapas 1–3 (empresas, usuarios, clientes propietarios y corredores).

**Validaciones y pruebas antes de avanzar:**
- Crear un inmueble con fotos, editarlo y cambiar su estado funciona; las fotos se guardan en Storage y se muestran.
- Un inmueble sin propietario no se puede publicar como captación activa.
- Los filtros (tipo, barrio/ciudad, valor, estado) devuelven los resultados correctos.
- Un usuario de otra empresa no ve los inmuebles.
- **Criterio de aceptación:** alta completa de un inmueble con fotos y su aparición correcta en listados y filtros.

**Explícitamente NO incluido:** portal público (Etapa 13); evaluaciones y PTAM (Etapa 10); contratos (Etapa 6).

**Qué se necesita de Victor:**
- Confirmar los tipos de inmueble y las características que quiere registrar.
- Confirmar los campos obligatorios de un inmueble.
- Confirmar si las fotos se suben desde el móvil, desde la computadora o ambas.

---

### ETAPA 5 — Gestión de corredores y visitas

**Objetivo:** organizar a los corredores y agendar, registrar y seguir las visitas a inmuebles, con su resultado.

**Entregables concretos:**
- **Funciones:** ficha de corredor (vinculada a usuario, con CRECI y datos profesionales); agenda de visitas; registro de visita realizada con resultado (interesado, sin interés, propuesta, reagendar); recordatorios básicos de visita; historial de visitas por inmueble y por cliente.
- **Tablas/migraciones:** `005_corredores_visitas.sql` — corredores, visitas.
- **Pantallas:** lista y ficha de corredores, agenda/calendario de visitas, formulario de visita, historial de visitas.

**Dependencias:** Etapas 1–4 (usuarios, clientes, inmuebles).

**Validaciones y pruebas antes de avanzar:**
- Agendar una visita con corredor, inmueble, cliente, fecha y hora funciona y aparece en la agenda.
- Registrar el resultado de una visita actualiza su estado y queda en el historial del inmueble y del cliente.
- No se pueden agendar dos visitas con el mismo corredor en el mismo horario (o se muestra un aviso claro, según decida Victor).
- **Criterio de aceptación:** ciclo completo de visita (agendada → realizada → resultado registrado) sin errores.

**Explícitamente NO incluido:** comisiones (se calculan en la Etapa 7 y se gestionan en la Etapa 12); notificaciones automáticas por WhatsApp (Etapa 14); sincronización con Google Calendar (fuera de alcance salvo decisión posterior).

**Qué se necesita de Victor:**
- Confirmar si los corredores son usuarios del sistema o solo registros (o ambos).
- Confirmar los datos de CRECI que deben registrarse por corredor.
- Confirmar la regla para choques de horario en la agenda.

---

### ETAPA 6 — Contratos y documentos automáticos

**Objetivo:** generar contratos y documentos a partir de plantillas con los datos reales del negocio, y guardarlos como PDF firmados o listos para firmar.

**Entregables concretos:**
- **Funciones:** plantillas de contrato (alquiler, venta, captación, prestación de servicios — según confirme Victor); generación automática del documento rellenando datos de cliente, inmueble, valores y plazos; generación de PDF; almacenamiento del PDF en Storage; historial de versiones del documento; estado del contrato (borrador, vigente, finalizado, rescindido).
- **Tablas/migraciones:** `006_contratos_documentos.sql` — plantillas, contratos, documentos generados.
- **Pantallas:** lista de plantillas, editor básico de plantilla, lista de contratos, ficha de contrato con PDF generado, generador de contrato paso a paso.

**Dependencias:** Etapas 1–5 (clientes, inmuebles, corredores, visitas).

**Validaciones y pruebas antes de avanzar:**
- Generar un contrato de prueba rellena correctamente todos los campos con datos reales del sistema (nombres, valores, fechas).
- El PDF se genera, se guarda y se puede descargar.
- Cambiar un dato (por ejemplo, el valor del alquiler) y regenerar actualiza el documento sin duplicar el contrato.
- Un contrato en borrador no se marca como vigente hasta confirmarlo.
- **Criterio de aceptación:** al menos un tipo de contrato se genera de punta a punta con datos correctos y PDF descargable.

**Explícitamente NO incluido:** firma electrónica con validez legal certificada (se deja el documento listo para firmar; la integración con un proveedor de firma es una decisión posterior); redacción de cláusulas legales (las aporta Victor o su asesor jurídico; no se inventan cláusulas); envío automático del contrato (Etapa 14).

**Qué se necesita de Victor:**
- Aportar las plantillas o los modelos de contrato que usa hoy (o confirmar quién los redacta).
- Confirmar los tipos de contrato que necesita en esta etapa.
- Confirmar el idioma de los documentos (español o portugués) y si algún documento debe ser en portugués por exigencia legal.
- Decidir si se integra firma electrónica más adelante (no en esta etapa).

---

### ETAPA 7 — Alquileres, cobros, recibos y liquidaciones

**Objetivo:** gestionar los alquileres vigentes, cobrar, emitir recibos y liquidar a propietarios y corredores.

**Entregables concretos:**
- **Funciones:** alquileres activos vinculados a contrato; calendario de vencimientos; registro de pagos y cobros; emisión de recibos en PDF; cálculo de liquidación al propietario (alquiler menos descuentos y comisiones — con las reglas que confirme Victor); comisiones de corredores por alquiler/venta; mora y multas solo con las reglas que Victor confirme; historial financiero por alquiler.
- **Tablas/migraciones:** `007_alquileres_cobros.sql` — alquileres, cobros, recibos, liquidaciones, comisiones.
- **Pantallas:** lista de alquileres, ficha de alquiler con vencimientos y pagos, registro de cobro, recibo en PDF, liquidación mensual por propietario y por corredor.

**Dependencias:** Etapas 1–6 (clientes, inmuebles, contratos, corredores).

**Validaciones y pruebas antes de avanzar:**
- Registrar un pago actualiza el saldo del alquiler y genera el recibo correcto.
- La liquidación mensual suma los valores correctos para un propietario de prueba con datos conocidos.
- La comisión de un corredor se calcula según la regla configurada y aparece en su liquidación.
- Un pago registrado dos veces por error se detecta o se puede corregir con trazabilidad.
- **Criterio de aceptación:** ciclo completo (vencimiento → cobro → recibo → liquidación) con valores verificados a mano contra los datos de prueba.

**Explícitamente NO incluido:** integración con bancos o pasarelas de pago (los pagos se registran manualmente); emisión de boletos o PIX automática; contabilidad fiscal (Etapa 12 cubre finanzas internas, no contabilidad fiscal).

**Qué se necesita de Victor:**
- Confirmar las reglas de comisión (porcentaje o valor fijo, por alquiler y por venta) — no se inventan porcentajes.
- Confirmar las reglas de mora/multa y de descuentos en la liquidación.
- Confirmar el formato del recibo y qué datos debe llevar.
- Confirmar el ciclo de liquidación (mensual, quincenal, otro).

---

### ETAPA 8 — Vistorias de entrada y salida

**Objetivo:** registrar el estado del inmueble al inicio y al final de un alquiler, con fotos y comparación, para respaldar devoluciones y reparaciones.

**Entregables concretos:**
- **Funciones:** vistoria de entrada y de salida vinculadas a un alquiler; checklist por ambiente (cocina, baños, dormitorios, etc.); fotos por ítem con subida a Storage; comparación entrada vs. salida con diferencias marcadas; informe en PDF; firma/confirmación de las partes (registro de quién confirma y cuándo).
- **Tablas/migraciones:** `008_vistorias.sql` — vistorias, ítems de vistoria, fotos de vistoria.
- **Pantallas:** lista de vistorias, formulario de vistoria con checklist y fotos, comparador entrada/salida, informe en PDF.

**Dependencias:** Etapas 1–7 (alquileres, contratos, inmuebles).

**Validaciones y pruebas antes de avanzar:**
- Completar una vistoria de entrada con fotos por ambiente funciona y se guarda.
- Completar la vistoria de salida del mismo alquiler permite comparar ítem por ítem y marca diferencias.
- El informe PDF muestra fotos y diferencias.
- Una vistoria no se puede vincular a un alquiler que no existe.
- **Criterio de aceptación:** par entrada/salida completo de un alquiler de prueba con informe PDF correcto.

**Explícitamente NO incluido:** valoración automática de daños en dinero (eso se resuelve en la Etapa 9 como reparación/reembolso); firma electrónica certificada.

**Qué se necesita de Victor:**
- Confirmar el checklist de ambientes e ítems que usa en sus vistorias.
- Confirmar quién hace la vistoria (corredor, asistente, perito) y quién la confirma.
- Confirmar el formato del informe que entrega hoy.

---

### ETAPA 9 — Reparaciones, inversiones y reembolsos

**Objetivo:** registrar reparaciones e inversiones en inmuebles, quién las paga y qué se reembolsa, con comprobantes.

**Entregables concretos:**
- **Funciones:** solicitud y registro de reparaciones vinculadas a inmueble y alquiler; clasificación (reparación, inversión/mejora); presupuestos y comprobantes (fotos o PDF en Storage); aprobación de gasto; registro de reembolsos al inquilino o al propietario; estado (pendiente, aprobada, en ejecución, concluida, reembolsada).
- **Tablas/migraciones:** `009_reparaciones.sql` — reparaciones, presupuestos, comprobantes, reembolsos.
- **Pantallas:** lista de reparaciones, ficha de reparación con comprobantes, flujo de aprobación, registro de reembolso.

**Dependencias:** Etapas 1–8 (inmuebles, alquileres, vistorias, finanzas básicas de la Etapa 7).

**Validaciones y pruebas antes de avanzar:**
- Registrar una reparación con presupuesto y comprobante funciona y queda vinculada al inmueble correcto.
- Aprobar un gasto cambia su estado y queda registrado quién aprobó y cuándo.
- Registrar un reembolso actualiza los saldos correspondientes y no permite reembolsar más que el gasto aprobado.
- **Criterio de aceptación:** ciclo completo (solicitud → aprobación → conclusión → reembolso) con comprobantes guardados.

**Explícitamente NO incluido:** contratación de proveedores dentro del sistema; pagos automáticos a proveedores; contabilidad de inversiones a largo plazo (eso es Etapa 12).

**Qué se necesita de Victor:**
- Confirmar quién puede solicitar, aprobar y pagar una reparación.
- Confirmar los tipos de gasto que distingue (reparación vs. inversión).
- Confirmar las reglas de reembolso (quién reembolsa a quién y en qué plazo).

---

### ETAPA 10 — Evaluaciones inmobiliarias y PTAM

**Objetivo:** producir evaluaciones inmobiliarias con comparables y generar el PTAM (Parecer Técnico de Avaliação Mercadológica) en PDF.

**Entregables concretos:**
- **Funciones:** ficha de evaluación vinculada a inmueble; registro de inmuebles comparables con fuente y valores; cálculo del valor estimado a partir de los comparables (con el método que Victor confirme); generación del PTAM en PDF con datos del evaluador, del inmueble, de los comparables y del valor concluido; historial de evaluaciones por inmueble.
- **Tablas/migraciones:** `010_evaluaciones_ptam.sql` — evaluaciones, comparables, documentos PTAM.
- **Pantallas:** lista de evaluaciones, formulario de evaluación, registro de comparables, vista previa y descarga del PTAM.

**Dependencias:** Etapas 1–4 y 6 (inmuebles, clientes, documentos PDF).

**Validaciones y pruebas antes de avanzar:**
- Crear una evaluación con al menos tres comparables de prueba calcula el valor estimado según el método confirmado.
- El PTAM en PDF contiene los datos del inmueble, los comparables y el valor, sin campos vacíos ni datos de otra evaluación.
- Cambiar un comparable actualiza el valor estimado.
- **Criterio de aceptación:** un PTAM completo generado de punta a punta con datos de prueba verificados a mano.

**Explícitamente NO incluido:** valores de mercado reales o inventados (los comparables los aporta Victor o se cargan desde fuentes que él indique); método de evaluación inventado (se aplica solo el método que Victor confirme); validez legal del PTAM como laudo (eso es Etapa 11, pericias).

**Qué se necesita de Victor:**
- Confirmar el método de evaluación que usa (cómo pondera los comparables).
- Confirmar la estructura y el contenido del PTAM que entrega hoy.
- Confirmar de dónde salen los comparables (portales, base propia, otros).
- Confirmar quién firma el PTAM (evaluador responsable, CRECI).

---

### ETAPA 11 — Pericias judiciales

**Objetivo:** gestionar pericias judiciales como trabajo separado de las evaluaciones comerciales, con expediente, plazos y laudo.

**Entregables concretos:**
- **Funciones:** expediente de pericia vinculado a proceso judicial (número de proceso, juzgado, partes); registro de plazos y diligencias; agenda de la pericia; carga de documentos del proceso; elaboración del laudo en PDF; control de honorarios periciales (valores solo los que Victor indique); estados del expediente.
- **Tablas/migraciones:** `011_pericias.sql` — pericias, diligencias, plazos, documentos del proceso, honorarios.
- **Pantallas:** lista de pericias, ficha de expediente con plazos, registro de diligencias, generador del laudo.

**Dependencias:** Etapas 1–4, 6 y 10 (clientes, inmuebles, documentos, evaluaciones como base técnica).

**Validaciones y pruebas antes de avanzar:**
- Crear un expediente con proceso, partes y plazos funciona y los plazos se muestran ordenados por vencimiento.
- Registrar una diligencia queda en el historial del expediente.
- Generar el laudo en PDF con los datos del expediente.
- Los expedientes de pericia no se mezclan con las evaluaciones comerciales en los listados.
- **Criterio de aceptación:** expediente completo de prueba (plazos, diligencias, laudo PDF) sin errores.

**Explícitamente NO incluido:** integración con sistemas judiciales (PJe u otros); asesoría jurídica; redacción automática del laudo por IA (la IA de la Etapa 14 no redacta laudos sin revisión humana).

**Qué se necesita de Victor:**
- Confirmar los datos que registra de cada proceso (número, juzgado, partes, tipo de acción).
- Confirmar la estructura del laudo que usa.
- Confirmar cómo controla los honorarios periciales.

---

### ETAPA 12 — Finanzas y administración

**Objetivo:** dar a la agencia una visión financiera completa: cuentas, movimientos, cuentas por pagar y por cobrar, y reportes.

**Entregables concretos:**
- **Funciones:** cuentas (caja, bancos); movimientos de ingresos y egresos clasificados por categoría; cuentas por pagar y por cobrar con vencimientos; conciliación básica con los cobros de alquileres (Etapa 7) y con reparaciones (Etapa 9); reportes: flujo de caja, resultado mensual, por pagar/por cobrar vencidos; panel de finanzas.
- **Tablas/migraciones:** `012_finanzas.sql` — cuentas, movimientos, categorías, cuentas por pagar/cobrar.
- **Pantallas:** panel financiero, lista de movimientos, cuentas por pagar y por cobrar, reportes con filtros por período.

**Dependencias:** Etapas 1–9 (alquileres, comisiones, reparaciones, reembolsos).

**Validaciones y pruebas antes de avanzar:**
- Registrar ingresos y egresos actualiza el saldo de la cuenta correctamente.
- Los cobros de alquiler de la Etapa 7 aparecen en finanzas sin duplicarse.
- El reporte de flujo de caja de un mes de prueba cuadra con los movimientos registrados.
- Una cuenta por pagar vencida aparece marcada como vencida.
- **Criterio de aceptación:** saldos y reportes de un mes de prueba verificados a mano, sin duplicados entre módulos.

**Explícitamente NO incluido:** contabilidad fiscal y emisión de notas fiscales; integración bancaria automática (open banking); nómina de empleados.

**Qué se necesita de Victor:**
- Confirmar las categorías de ingresos y egresos que usa.
- Confirmar las cuentas que maneja (caja, bancos).
- Confirmar los reportes que necesita cada mes.

---

### ETAPA 13 — Portal público

**Objetivo:** publicar inmuebles disponibles en un portal público para captar interesados, sin exponer datos internos ni personales.

**Entregables concretos:**
- **Funciones:** publicación de inmuebles marcados como públicos; búsqueda pública con filtros (tipo, ciudad/barrio, valor, alquiler/venta); ficha pública del inmueble con fotos y descripción; formulario de contacto/interés que crea un lead en el CRM; panel de control de qué se publica y qué no.
- **Tablas/migraciones:** `013_portal.sql` — ajustes de publicación por inmueble, leads del portal (o reutilización de clientes/interesados de la Etapa 3).
- **Pantallas:** portal público (lista y ficha), panel de publicación, lista de leads recibidos.

**Dependencias:** Etapas 1–4 (inmuebles, fotos, CRM) y Etapa 2 (separación público/privado).

**Validaciones y pruebas antes de avanzar:**
- Un inmueble marcado como público aparece en el portal; uno no marcado no aparece.
- La búsqueda pública con filtros devuelve solo inmuebles públicos.
- Enviar el formulario de contacto crea un lead visible en el CRM.
- El portal no muestra datos personales del propietario ni datos internos (comisiones, valores internos).
- **Criterio de aceptación:** publicación, búsqueda y captación de un lead de prueba funcionando de punta a punta, sin filtración de datos internos.

**Explícitamente NO incluido:** pago en línea o reserva en línea; dominio propio y posicionamiento SEO avanzado (el dominio se decide aparte, ver registro de decisiones); integración con portales externos (VivaReal, OLX, etc.).

**Qué se necesita de Victor:**
- Confirmar el dominio del portal (ver registro de decisiones, punto 5).
- Confirmar qué datos del inmueble se muestran en público y cuáles no.
- Confirmar qué pasa con un lead del portal (quién lo atiende y en cuánto tiempo).

---

### ETAPA 14 — Inteligencia artificial y WhatsApp

**Objetivo:** añadir un asistente de IA que ayude dentro de la plataforma y comunicación por WhatsApp Business para avisar y atender clientes.

**Entregables concretos:**
- **Funciones:** asistente de IA dentro de la plataforma (responder preguntas sobre inmuebles, clientes, vencimientos y reportes usando solo datos de la empresa del usuario); resúmenes automáticos (por ejemplo, resumen de un cliente o de un alquiler); integración con WhatsApp Business API: envío de recordatorios (vencimientos, visitas) y recepción de mensajes que se registran en el CRM; plantillas de mensajes aprobadas; registro de consentimiento para WhatsApp.
- **Tablas/migraciones:** `014_ia_whatsapp.sql` — conversaciones de WhatsApp, mensajes, plantillas, registro de uso de IA.
- **Pantallas:** chat del asistente, bandeja de WhatsApp, gestión de plantillas, configuración de recordatorios.

**Dependencias:** Etapas 1–13 (todos los datos que la IA consulta y los flujos que WhatsApp notifica); especialmente CRM (3), visitas (5), alquileres (7) y finanzas (12).

**Validaciones y pruebas antes de avanzar:**
- El asistente responde preguntas sobre datos reales de prueba de la empresa correcta y no revela datos de otra empresa.
- El asistente dice que no sabe cuando no tiene el dato, en lugar de inventarlo.
- Enviar un recordatorio de vencimiento por WhatsApp llega al número de prueba y queda registrado.
- Recibir un mensaje por WhatsApp lo registra en el historial del cliente correcto.
- Ningún mensaje se envía sin consentimiento registrado.
- **Criterio de aceptación:** asistente y WhatsApp probados de punta a punta con números y datos de prueba, sin envío a clientes reales.

**Explícitamente NO incluido:** atención automática por IA que cierre negocios o firme compromisos; llamadas de voz; integración con el WhatsApp personal (solo WhatsApp Business API); entrenamiento de modelos con datos de clientes.

**Qué se necesita de Victor:**
- Crear la cuenta de WhatsApp Business y completar la verificación de Meta (ver registro de decisiones, punto 4).
- Elegir el proveedor de IA (ver registro de decisiones, punto 6).
- Confirmar qué recordatorios se envían por WhatsApp y con qué antelación.
- Confirmar el texto de las plantillas de mensajes.

---

### ETAPA 15 — Seguridad avanzada, auditoría, backups y pruebas finales

**Objetivo:** dejar la plataforma endurecida, auditada, con backups verificados y probada de punta a punta antes de usarla con datos reales.

**Entregables concretos:**
- **Funciones:** registro de auditoría (quién hizo qué, cuándo, sobre qué registro); revisión de todas las políticas RLS; verificación de backups y procedimiento de restauración probado; revisión de cumplimiento LGPD (consentimientos, anonimización, exportación de datos personales); pruebas finales de punta a punta de los flujos principales; corrección de los errores encontrados; documentación final de operación (cómo entrar, cómo respaldar, cómo recuperar).
- **Tablas/migraciones:** `015_auditoria.sql` — tabla de auditoría y ajustes finales de seguridad.
- **Pantallas:** visor de auditoría (según rol), panel de estado de backups.

**Dependencias:** todas las etapas anteriores (1–14).

**Validaciones y pruebas antes de avanzar:**
- Prueba de restauración: se restaura un backup en un entorno de prueba y los datos coinciden.
- Prueba de intrusión básica: un usuario sin permisos no accede a datos de otra empresa ni a funciones de administrador.
- Prueba de auditoría: cada acción relevante de prueba aparece registrada con usuario, fecha y registro afectado.
- Pruebas de punta a punta de los flujos principales (cliente → inmueble → visita → contrato → alquiler → cobro → liquidación; evaluación → PTAM; vistoria entrada/salida) sin errores.
- Revisión LGPD: exportar los datos personales de un cliente de prueba y anonimizarlo funciona.
- **Criterio de aceptación:** restauración verificada, auditoría registrando, pruebas de punta a punta en verde y revisión LGPD completada. Solo entonces la plataforma se considera lista para datos reales.

**Explícitamente NO incluido:** certificación formal de seguridad por terceros; auditoría legal externa; puesta en producción con datos reales sin la autorización expresa de Victor después de esta etapa.

**Qué se necesita de Victor:**
- Autorización expresa para el uso con datos reales (después de ver los resultados de esta etapa).
- Confirmar quién es el responsable de los backups y con qué frecuencia se revisan.
- Confirmar el plan de entrada de datos reales (qué se migra primero y quién lo hace).

---

## 3. Riesgos y mitigaciones

| Riesgo | Impacto | Mitigación |
|---|---|---|
| El modelo de datos de la Etapa 1 queda corto y hay que rehacer tablas en etapas tardías | Retrabajo grande en varias etapas | Revisar el modelo con Victor al cerrar la Etapa 1; diseñar con campos genéricos (metadatos) donde haya incertidumbre; migraciones incrementales, nunca edición destructiva del esquema. |
| Plantillas de contratos y PTAM con contenido legal incorrecto | Documentos inválidos o riesgo legal | Victor o su asesor aportan los textos; la plataforma solo rellena datos; nunca se inventan cláusulas ni valores. |
| Reglas de comisiones, mora y liquidaciones no definidas | Cálculos errados y desconfianza | No se programa ninguna regla sin la confirmación escrita de Victor; las reglas quedan configurables, no fijas en el código. |
| WhatsApp Business API rechazada o demorada por Meta | Etapa 14 bloqueada | Preparar la etapa con recordatorios internos primero; la verificación de la cuenta se inicia con antelación, en paralelo a etapas anteriores, sin bloquearlas. |
| Pérdida de datos o acceso no autorizado | Daño grave e incumplimiento LGPD | RLS desde la Etapa 1; backups verificados en la Etapa 15 (y antes, de forma manual); auditoría; nunca exponer claves; revisión de permisos en cada puerta de etapa. |
| Alcance creciente ("una función más" en cada etapa) | Etapas que no terminan nunca | Cada ficha dice qué NO incluye; lo nuevo va a una lista de pendientes para después de la Etapa 15, no dentro de la etapa en curso. |
| Datos reales mezclados con datos de prueba | Contaminación de la base | Entornos separados (desarrollo y producción) desde la Etapa 2; datos reales solo después de la Etapa 15 y con autorización expresa. |
| Dependencia de una sola persona para decisiones | Etapas paradas esperando respuestas | El registro de decisiones (sección 4) se revisa al inicio de cada etapa; las decisiones pendientes se piden con antelación, no el día de la puerta de etapa. |
| Costos de servicios (Supabase, IA, WhatsApp) no previstos | Sorpresa en la factura | Usar los niveles gratuitos o más bajos al inicio; revisar consumo en cada puerta de etapa; no contratar planes de pago sin aprobación de Victor. |

---

## 4. Registro de decisiones pendientes de Victor

| # | Decisión | Opciones / notas | Etapa en que bloquea | Estado |
|---|---|---|---|---|
| 1 | Nombre del proyecto / agencia | Victor escribió "Corretora-Mariel-Lopez-pública" como posible nombre de proyecto/agencia. **A confirmar:** nombre exacto, si es el nombre de la agencia, del repositorio, o de ambos, y ortografía final. | 1–2 (nombre del repositorio y del proyecto) | Pendiente |
| 2 | Proyecto de Supabase | Crear el proyecto en Supabase (organización, región más cercana, plan inicial gratuito). Entregar URL y clave anónima como variables de entorno. | 2 | Pendiente |
| 3 | Repositorio de GitHub | Crear el repositorio (nombre según decisión 1), público o privado, y quién tiene acceso. No se crea ningún repositorio sin su autorización. | 2 | Pendiente |
| 4 | Cuenta de WhatsApp Business | Crear la cuenta de WhatsApp Business y completar la verificación de Meta (empresa, número de teléfono dedicado, perfil comercial). Es un trámite de Meta que puede demorar; conviene iniciarlo antes de la Etapa 14. | 14 | Pendiente (iniciar con antelación) |
| 5 | Dominio | Elegir el dominio del portal público (y si se compra uno nuevo o se usa uno existente). Sin dominio no hay portal público con dirección propia, aunque el portal puede probarse antes con la dirección temporal del despliegue. | 13 | Pendiente |
| 6 | Proveedor de LLM (IA) | Elegir el proveedor del modelo de lenguaje para el asistente de la Etapa 14 (opciones a comparar en esa etapa: costo, idioma español/portugués, privacidad de datos). No se elige ahora; se decide antes de la Etapa 14. | 14 | Pendiente (decidir antes de la Etapa 14) |
| 7 | Roles y permisos | Confirmar la lista de roles y qué puede hacer cada uno (administrador, corredor, asistente, financiero, perito). | 2 | Pendiente |
| 8 | Reglas de comisiones y liquidaciones | Confirmar porcentajes/valores de comisión, mora, descuentos y ciclo de liquidación. No se inventan valores. | 7 | Pendiente (definir antes de la Etapa 7) |
| 9 | Idioma de los documentos legales | Confirmar si contratos, recibos y PTAM van en español, en portugués o en ambos. | 6 | Pendiente (definir antes de la Etapa 6) |
| 10 | Método de evaluación y estructura del PTAM | Confirmar el método de ponderación de comparables y la estructura del PTAM que usa hoy. | 10 | Pendiente (definir antes de la Etapa 10) |

---

## 5. Resumen del camino

1. **Etapa 1:** papeles y base de datos. Nada de código de aplicación todavía.
2. **Etapas 2–5:** acceso seguro, clientes, inmuebles y visitas — el núcleo operativo.
3. **Etapas 6–9:** documentos, dinero y estado de los inmuebles — el núcleo legal y financiero del alquiler.
4. **Etapas 10–11:** evaluaciones, PTAM y pericias — el trabajo técnico de la agencia.
5. **Etapas 12–13:** finanzas completas y portal público — la agencia se ve hacia adentro y hacia afuera.
6. **Etapas 14–15:** inteligencia artificial, WhatsApp, seguridad final y pruebas — la plataforma queda lista para datos reales.

Cada etapa se cierra con su puerta de etapa. Sin autorización de Victor, no hay etapa siguiente.
