# Informe del Complemento — Sistema exclusivo Mariel López (§28–39 + enlaces únicos)

Fecha: 2026-12-14 · Etapa 20 · Migración **019_formularios_captacao_preanalise.sql**
(aplicar en el Supabase real **antes** de publicar este frontend; no aplicada
por el equipo de desarrollo).

## §28 — Una sola inmobiliaria

Dependencias comprobadas por grep antes de tocar: la creación de empresa
vivía solo en `CompanyOnboardingPage` + `createCompanyWithAdminProfile`
(únicos consumidores: esa página y su test), la ruta `/empresas/nueva` y las
redirecciones de `RequireAuth`/`RegisterPage`. No existía selector ni cambio
de empresa en la UI.

- Eliminado: página de creación de empresa, servicio
  `createCompanyWithAdminProfile`, ruta de registro empresarial y textos que
  ofrecían crear empresa.
- Nuevo: `/convite` (`InviteOnlyPage`) — «Acesso somente por convite… Não é
  possível criar uma nova empresa aqui» + canje de código de convite
  (migración 017). `/empresas/nueva` redirige a `/convite` para enlaces
  antiguos. Usuario sin empresa → `/convite`, sin opción de crear empresa.
- En BD (019): retirada la política `companies_insert_authenticated`
  (migración 002); crear una empresa nueva queda bloqueado por RLS y está
  verificado en `verify:db`. La empresa existente no se toca.
- Conservado intacto: `company_id`, RLS, tablas, página Empresa editable,
  miembros/roles, y `partner_companies` (asociadas = socios externos, no
  empresas del sistema).
- Detalle completo: `docs/COMPLEMENTO-28-29.md`.

## §29 — Velocidad y optimización

Medido antes/después con `npm run build` (detalle en
`docs/COMPLEMENTO-28-29.md`):

| | Antes (Etapa 19) | Después (Etapa 20) |
|---|---|---|
| JS inicial | 1 chunk único 1.861,99 kB (gzip 554,42) | entrada 43,65 kB (gzip 12,60) + vendor-react 302,92/95,67 + vendor-supabase 218,88/56,77 + vendor-query 43,44/13,18 |
| CSS | 48,01 kB (gzip 9,11) | 48,40 kB (gzip 9,17) |
| Carga inicial total | ≈563,5 kB gzip | ≈194 kB gzip (**−66 % aprox.**) |
| Chunks | 1 | 156 (lazy por ruta/módulo) |

- `React.lazy` por ruta en los 22 módulos (`src/lib/lazyPage.tsx`); el menú
  y el descubrimiento de rutas siguen síncronos.
- `manualChunks`: vendor-react/supabase/query/pdf/qrcode; pdf-lib
  (418,63 kB) y qrcode quedan **fuera** de la carga inicial (verificado en
  `dist/index.html`).
- Imágenes con `loading="lazy"` (galería y hero; primera imagen eager),
  TanStack Query staleTime 60 s + gcTime 10 min, auditoría limitada a 200
  registros recientes. Sin dependencias nuevas.

## §30/35 — Módulo Formulários

Categoría propia **Formulários** en la sidebar con subcategorías: Todos,
Captação, Pré-análise, Compra, Locação, Avaliação, Regularização,
Personalizados, Respostas, Arquivados (categorías sin formulario muestran
estado vacío honesto; nada simulado). Admin: activar/desactivar, copiar
enlace, compartir por WhatsApp, respuestas con fecha/hora, descarga
CSV/JSON, convertir a CRM tras aprobación humana, historial.

## Enlaces únicos por cliente (requisito adicional)

- «Gerar link para cliente» en el admin (contacto del CRM existente o
  nombre/WhatsApp/email, expiración configurable 7–90 días): cada generación
  crea un token opaco nuevo (64 hex, se muestra una sola vez; en BD solo el
  SHA-256, patrón convites 017) → URL `/formularios/link/<token>` para
  WhatsApp o correo.
- Pre-vinculable a un contacto; al completarse, los datos quedan vinculados
  a ese cliente y a ese enlace. Trazabilidad completa: destinatario, creado,
  expira, completado, estado pendente/completado/expirado/revogado.
- Un solo uso: completado/expirado/revocado rechaza con pantalla clara sin
  datos. Reenvío controlado = generar enlace nuevo (revoca el pendiente).
- El enlace genérico por slug sigue existiendo solo si
  `allow_generic_link` está activo; si se desactiva, el envío sin token se
  rechaza (`link_required`).

## §31/32 — Captação de imóveis

Formulario público sin login `/formularios/captacao-imoveis`, identidad
Mariel López, 12 secciones exactas de la especificación (referencia
form-cap-victorsilot.vercel.app verificada accesible), validación por paso,
borrador local sin CPF/RG, honeypot, adjuntos opcionales con control
tipo/tamaño (hoy solo metadatos en el payload, declarado honestamente en la
UI; falta bucket de upload público seguro). Valor mínimo rotulado «uso
interno», guardado en `capture_intakes.internal_min_price`, nunca público.
Al enviar (RPC): dedupe propietario por CPF/email/WhatsApp, contacto tipo
proprietario, `capture_intakes` pendiente de análisis + inmueble preliminar
en estado `capture` **sin publicar**, origen formulario de captação,
notificación interna + tarea de seguimiento, consentimiento LGPD con
versión y timestamp. La aprobación y conversión a cartera oficial es humana.

## §33/34 — Pré-análise de financiamento

Público sin login `/formularios/pre-analise-financiamento`, 6 pasos
(referencia formulario-simulacion.vercel.app verificada), cónyuge
condicional, simulación transparente: parcela máxima estimada =
máx(0, 30 % de la renta familiar declarada − compromisos), aviso «estimativa
preliminar, não é aprovação de crédito», compartir resumen por WhatsApp sin
CPF. Al enviar: valida CPF, dedupe comprador, cónyuge relacionado, datos
guardados como declarados/no comprobados (`is_declared_not_verified`),
simulación con historial en `financing_preanalyses`, cliente en embudo de
venta, notificación + tarea, sección de pré-análise en la ficha del cliente
(con botón de generar enlace único).

## §36/37 — Seguridad y rendimiento de formularios

- Envío público solo vía RPC `SECURITY DEFINER` con `search_path` fijo,
  validación server-side (CPF con dígitos verificadores, consentimiento
  LGPD obligatorio, tamaño/estructura de payload), honeypot silencioso,
  rate-limit 5/hora por email/WhatsApp; anon sin acceso directo a las tablas
  nuevas. Sin service_role en frontend, sin datos sensibles en URL (solo
  token opaco), respuestas solo para usuarios autorizados (RLS).
- El envío se guarda siempre con formulario activo; si el procesamiento
  falla queda `processing_error` para revisión, sin perder información.
- Formularios móviles ligeros (sin pdf-lib/qrcode), progreso guardado,
  error de envío conserva el borrador y permite reintentar.

## §38 — Pruebas

- `verify:db`: **TODO EN VERDE, 160 checks** (41 nuevos de la 019 + cierre
  §28): captação completa no publicada + notificación/tarea, dedupe, CPF
  inválido guardado sin contacto, honeypot, pré-análise con cónyuge/embudo/
  simulación, inactivo, rate-limit, enlace único/hash/un solo uso/expirado/
  revocado/pre-vinculado/trazabilidad, `allow_generic_link=false`, crear
  empresa bloqueado por RLS.
- `rls-review`: **TODO EN VERDE, 287 checks, 71 tablas** con RLS; anon solo
  en allow-list 013/016, sin acceso a las 3 tablas nuevas.
- Suite Vitest completa: **767/767 tests, 93 archivos** (715 de la Etapa 19
  + 52 nuevos: 43 de formularios/enlaces, 9 de empresas/invite-only/lazy).
  Typecheck y lint limpios; build OK con 156 chunks.

## Pendientes honestos

1. Aplicar la migración 019 en el Supabase real antes de publicar el
   frontend (orden: migración → deploy).
2. Adjuntos: falta upload público seguro (bucket `form-documents` pendiente
   desde la 016); hoy solo metadatos validados en cliente.
3. Anon conserva GRANTs directos de la 016 que usa la página antigua por
   token; revocarlos exige migración propia cuando la UI migre 100 % a RPC.
4. Categorías Compra/Locação/Avaliação/Regularização sin formulario base
   todavía (estructura lista, estado vacío honesto).
5. Backup/restauración con datos reales sigue pendiente (Etapas anteriores).
