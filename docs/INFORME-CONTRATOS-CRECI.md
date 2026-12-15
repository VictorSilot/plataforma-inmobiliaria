# Informe Etapa 21 — Contratos CRECI-MS completos (14/12/2026)

Autorización de Victor: extraer los contratos del CRECI-MS y convertirlos
en plantillas bonitas/premium dentro del módulo de contratos, con
autocompletado desde inmueble/cliente/vendedor/fiador/corredor/empresa,
fecha automática (hoy, editable), firma por gov.br y contrato guardado
anclado a cliente, inmueble, vendedor y corredor.

## Extracción (42/42)

- Página oficial: https://crecims.gov.br/modeloscontratos.php
- Verificados uno a uno el 14/12/2026: **42/42 enlaces funcionan, todos
  PDF con texto extraíble** en `crecims.gov.br/docs/modelosdecontratos/`.
- Cada entrada del catálogo (`src/features/contratos/creciCatalog.ts`)
  guarda ahora su `fonteArquivoUrl` individual verificada, categoría y
  estructura completa: partes con roles, campos variables `{{...}}`,
  cláusulas numeradas por tema, local/fecha, firmas y cita de la fuente
  con fecha de consulta.
- Cuidado jurídico (sin cambios respecto a Etapa 19): las plantillas son
  estructuras editables marcadas `[REVISAR/APROVAR ANTES DE USO
  COMERCIAL]`, con aviso de revisión en el texto; no se afirma validez
  jurídica y las cláusulas deben redactarse/aprobarse antes de uso con
  cliente (ver `docs/CONTRATOS-CRECI-MS.md`). Varios modelos del portal
  son antiguos o de otras regiones (p. ej. referencias a Natal/Fortaleza)
  y "Kit Corretor" es un compendio, no un contrato único: queda como
  referencia.
- Importación: botón **"Importar modelos CRECI-MS (42)"** en Modelos y en
  el wizard cuando no hay modelos. Idempotente (salta ya importados por
  `catalog_id`/nombre), crea `contract_templates` en pt-BR con
  `fields_schema` solo de campos digitados, `source` = URL oficial,
  `review_status = referencia_para_revisao`. Editables como cualquier
  modelo (nueva versión al editar).

## Autocompletado

Al escoger inmueble vienen dirección, código comercial, ciudad, barrio,
tipo, cuartos/baños/suites/vagas, áreas y precios (alquiler/venta). Al
escoger cliente/propietario(vendedor/locador)/fiador/corredor vienen
nombre, documento y CRECI del corredor. De la empresa salen nombre,
CNPJ, CRECI jurídico, dirección, email y teléfono (datos ya definidos
en la ficha de empresa/corredores). Solo se digitan los campos variables
del modelo (comisión, plazos, garantía, etc.: sin defaults financieros
inventados). Al escoger el inmueble, el propietario registrado se
preselecciona solo. Fecha de assinatura: **hoy por defecto**, editable
con selector de fecha. Enlaces desde fichas: `/contratos/nuevo?cliente=`,
`?imovel=&proprietario=` precargan la selección.

## Diseño premium

PDF y vista previa con cabecera azul marino, logo dorado oficial
(`logo-mariel-dorado.jpg`), línea dorada, título, paginación y pie
institucional con empresa · CRECI · corredor. Vista previa en pantalla
como hoja de documento antes de generar.

## Firma gov.br

En la ficha del contrato, tarjeta **"Assinatura gov.br"**: descargar el
PDF final → firmar en la assinatura eletrônica gov.br (enlace oficial)
→ subir el PDF firmado, que queda registrado como versión final
(`signed_pdf_storage_path`, `signed_at`, `signature_provider='gov.br'`,
quién subió y cuándo) y descargable. La plataforma **no simula** firma
electrónica interna ni activa el contrato sola.

## Anclajes

El contrato guarda `client_id`, `owner_id` (vendedor/locador),
`guarantor_id` (fiador, nuevo), `property_id` y `broker_id`. Visible en
la ficha del cliente (como cliente/propietario/fiador) y en la ficha del
inmueble, sección **Contratos** con estado, fecha de firma y botón para
generar uno nuevo ya vinculado. La ficha del contrato enlaza cliente,
propietario, fiador, inmueble, modelo y muestra corredor con CRECI.

## Migración 020 (aplicar antes del deploy, no aplicada por esta etapa)

`db/migrations/020_contratos_creci_ms.sql`, solo aditiva e idempotente:
`contracts.guarantor_id` (FK contacts) + índices de anclaje;
`contracts.signature_provider/signed_uploaded_at/signed_uploaded_by`;
`contract_templates.source/catalog_id/review_status`. Sin tablas nuevas;
RLS existente intacta.

## Pendientes honestos

1. Aplicar migración 020 en el Supabase real antes de publicar el
   frontend (orden del agente principal).
2. Revisión jurídica y redacción completa de cláusulas de cada modelo
   antes de uso comercial (el aviso permanece en el documento).
3. Bucket `contract-documents` debe existir en Storage para que el PDF
   firmado quede subido; si no, queda registrado como pendiente de envío
   (degradación elegante ya existente) y hay que resubirlo.
4. Datos de empresa (CNPJ/CRECI/dirección) y corredores deben estar
   completos en sus fichas para que salgan solos en el documento.
