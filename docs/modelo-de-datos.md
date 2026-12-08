# Modelo de datos — Plataforma Inmobiliaria Inteligente

> **Etapa 1 — Diseño y esquema.** Este documento es la referencia canónica de nombres de tablas y columnas. El archivo SQL `db/migrations/001_schema_inicial.sql` implementa solo el núcleo (10 tablas); las migraciones posteriores añadirán el resto de módulos con exactamente los mismos nombres definidos aquí.
>
> **Idioma:** documento en español. **Identificadores SQL:** inglés, `snake_case`, en minúsculas.
> **Stack:** React + TypeScript (frontend), Supabase — PostgreSQL + Auth + Storage (backend).
> **Alcance:** aplicación real, no demo. Futuro SaaS multi-tenant: cada tabla de negocio pertenece a una empresa (`company_id`).

---

## 1. Convenciones

### 1.1 Generales

| Regla | Detalle |
|---|---|
| Clave primaria | `id uuid PRIMARY KEY DEFAULT gen_random_uuid()` en todas las tablas. |
| Tenant | Toda tabla de negocio (salvo `companies` y las tablas globales de catálogo) tiene `company_id uuid NOT NULL REFERENCES companies(id)`. Es la base del aislamiento multi-tenant y de las políticas RLS. |
| Auditoría temporal | `created_at timestamptz NOT NULL DEFAULT now()` y `updated_at timestamptz NOT NULL DEFAULT now()` en todas las tablas. `updated_at` se mantiene con un trigger (`set_updated_at()`). |
| Borrado | **Sin borrado físico en datos de negocio.** Borrado lógico mediante `status` (p. ej. `archived`, `cancelled`, `inactive`) o `deleted_at timestamptz` donde se indique. Solo se borran físicamente registros sin valor legal (borradores, estadísticas derivadas). |
| Nombres | Tablas en plural, inglés, `snake_case` (`rental_contracts`). Columnas en inglés, `snake_case`. Claves foráneas: `<tabla_singular>_id` (`property_id`, `owner_id`). |
| Dinero | `numeric(14,2)` — nunca `float`/`double`. Moneda: BRL por defecto; la columna `currency` solo aparece donde se prevé multi-moneda (finanzas). |
| Fechas | `date` para fechas civiles (vencimiento, nacimiento), `timestamptz` para instantes (creación, visita, envío). |
| Enums | Tipos `ENUM` de PostgreSQL para estados con un conjunto cerrado y estable (ver §2). Si un estado puede crecer por configuración del usuario, se usa tabla de catálogo en su lugar. |
| Índices | Índice en cada `company_id`, en cada FK y en cada columna usada para filtrar/ordenar habitualmente (ver §12). |
| Archivos | En la base solo se guarda la **ruta** en Supabase Storage (`storage_path text`), nunca el binario. Las rutas de PDF siguen el patrón `<company_id>/<módulo>/<id>/<archivo>.pdf`. |

### 1.2 JSONB: qué va normalizado y qué va en `jsonb`

**Normalizado (tabla o columna propia):** todo lo que se filtra, se ordena, se suma, se audita o tiene reglas de negocio — estados, fechas, valores, relaciones entre entidades, cargos y pagos de alquiler, ítems de inspección y de reparación, quesitos, comparables.

**`jsonb` (intencionado):**

| Campo | Motivo |
|---|---|
| `properties.features` | Características variables del inmueble (piscina, churrasqueira, mobiliado, energía solar…). No se filtra por igualdad exacta de forma crítica; la búsqueda usa índices GIN. |
| `properties.negotiation_terms` | Condiciones de negociación libres por inmueble (acepta permuta, financiación, entrada mínima…). |
| `contracts.data` | Datos variables de cada contrato según su plantilla (cláusulas rellenadas). La estructura fija (partes, inmueble, valores) vive en columnas propias. |
| `contract_templates.fields_schema` | Definición de los campos editables de la plantilla. |
| `valuations.market_data` | Datos de mercado de referencia usados en la tasación (índices, fuentes). El resultado y los comparables van normalizados. |
| `audit_log.old_data` / `new_data` | Instantánea del registro antes/después del cambio. |
| `listings.seo_data` | Metadatos SEO del anuncio. |
| `form_submissions.payload` | Respuestas del formulario público (la estructura varía por tipo de formulario). |
| `messages.metadata` | Datos del proveedor (WhatsApp/email): `message_id` externo, errores, entregas. |
| `notifications.payload` | Datos variables de la notificación. |
| `profiles.preferences` | Preferencias de UI del usuario. |
| `companies.settings` | Configuración de la empresa (logo, colores, comisiones por defecto). |

Regla práctica: si un campo aparece en un `WHERE`, un `ORDER BY` o un `SUM`, no va en `jsonb`.

### 1.3 Datos sensibles y LGPD

- CPF, CNPJ, RG, fecha de nacimiento y dirección completa son **datos personales** (LGPD). No se exponen en el portal público ni en listados sin necesidad. El acceso se registra en `audit_log`.
- No se guardan contraseñas, claves ni secretos en ninguna tabla. La autenticación es Supabase Auth; `profiles.id` referencia `auth.users(id)`.
- `contacts.consent_lgpd_at` y `contacts.consent_lgpd_source` registran el consentimiento para contacto/comunicación.

### 1.4 Dinero de terceros vs. dinero propio (regla financiera)

El alquiler cobrado al inquilino **no es ingreso propio**: es dinero de terceros que se transfiere al propietario menos la comisión de administración. Por eso:

- `rent_charges` / `rent_payments` registran lo cobrado al inquilino.
- `owner_settlements` registran lo transferido al propietario y la comisión retenida.
- `financial_transactions` registra **una sola vez** cada movimiento real de caja, con `money_type` (`own` | `third_party`) y `transaction_type` (`receivable` | `payable` | `income` | `expense`). La comisión de administración es `income` propio; el repasse al propietario es `payable` de terceros. **Nunca** se crea una transacción financiera duplicada a partir de un cobro de alquiler y, además, de su liquidación: la liquidación referencia el cobro (`rent_payment_id`) y la transacción referencia la liquidación.
- `monthly_results` es una tabla **derivada** (resumen mensual por empresa), recalculada, no la fuente de verdad.

---

## 2. Enums

```sql
-- Tenencia / usuarios
company_status:        active | suspended | cancelled
profile_status:        active | invited | suspended | inactive
-- CRM
contact_type:          person | company
contact_status:        active | prospect | inactive | archived | blocked
contact_origin:        referral | portal | whatsapp | instagram | walk_in | advertisement | other
marital_status:        single | married | divorced | widowed | stable_union | other
contact_role:          owner | buyer | seller | tenant | future_tenant | investor | lawyer | supplier | worker | other
interaction_type:      call | whatsapp | email | meeting | visit | note | other
interaction_channel:   phone | whatsapp | email | in_person | portal
task_status:           pending | in_progress | done | cancelled | overdue
task_priority:         low | medium | high | urgent
-- Inmuebles / captaciones
property_type:         house | apartment | land | commercial | rural | studio | townhouse | other
property_purpose:      sale | rent | sale_and_rent | administration | appraisal | capture
property_status:       available | reserved | rented | sold | under_negotiation | capture | inactive | archived
property_condition:    new | excellent | good | regular | needs_renovation
capture_status:        active | expired | cancelled | converted | pending_signature
capture_exclusivity:   exclusive | non_exclusive
-- Contratos
contract_status:       draft | pending_signature | active | expired | terminated | cancelled
contract_template_status: active | archived
signature_status:      pending | signed | declined
-- Visitas
visit_status:          scheduled | confirmed | done | cancelled | no_show | rescheduled
visit_outcome:         interested | not_interested | proposal | undecided | no_answer
visit_interest_level:  low | medium | high
-- Alquileres
rental_contract_status: draft | active | expired | terminated | cancelled | under_renewal
guarantee_type:        deposit | guarantor | insurance | bank_guarantee | none
rent_charge_status:    pending | paid | partially_paid | overdue | cancelled | in_collection
payment_method:        pix | bank_transfer | boleto | cash | card | other
rent_receipt_status:   issued | cancelled
settlement_status:     pending | paid | partially_paid | cancelled
-- Inspecciones
inspection_type:       entry | exit | periodic
inspection_status:     scheduled | in_progress | done | cancelled
item_condition:        new | excellent | good | regular | damaged | missing
-- Reparaciones
repair_status:         planned | quoted | approved | in_progress | done | cancelled
repair_item_status:    pending | done | cancelled
quote_status:          pending | approved | rejected | expired
reimbursement_status: active | fully_reimbursed | written_off | cancelled
-- Corretores / comisiones
broker_status:         active | inactive | suspended
commission_status:     pending | approved | paid | cancelled
commission_rule_type:  sale | rent | capture | administration | referral
-- Tasaciones
valuation_purpose:     sale | purchase | rent | judicial | financing | insurance | inventory | other
valuation_method:      comparative | income | cost | mixed
valuation_status:      requested | in_progress | done | delivered | cancelled
comparable_source:     portal | internal | registry | broker | other
-- Judicial
case_status:           active | suspended | archived | closed | cancelled
case_role:             plaintiff | defendant | expert | assistant | other
question_status:       pending | answered | cancelled
proceeding_type:       hearing | filing | decision | deadline | expert_report | other
diligence_status:      scheduled | done | cancelled | pending
diligence_type:        inspection | measurement | photo | interview | document_collection | other
-- Finanzas
account_type:          bank | cash | wallet | other
transaction_type:      receivable | payable | income | expense
money_type:            own | third_party
financial_status:      pending | paid | partially_paid | overdue | cancelled
financial_category_type: income | expense | transfer
-- Portal
listing_status:        draft | published | paused | sold | rented | archived
inquiry_status:        new | contacted | qualified | discarded | converted
-- Formularios
form_type:             rental_candidate | buyer | owner | capture | valuation
form_status:           open | submitted | under_review | approved | rejected | expired
submission_status:     new | under_review | approved | rejected | converted
-- Mensajería
message_direction:     inbound | outbound
message_channel:       whatsapp | email | sms
message_status:       queued | sent | delivered | read | failed | received
reminder_status:       pending | sent | done | cancelled | snoozed
notification_type:     task | payment | contract | visit | case | system | other
notification_status:   unread | read | archived
-- Auditoría / respaldos
audit_action:          insert | update | delete | login | export | view
backup_status:         scheduled | running | done | failed
backup_type:           full | incremental | manual
```

---

## 3. Tenencia (multi-tenant), usuarios y roles

### 3.1 `companies`

| Columna | Tipo | Restricción | Descripción |
|---|---|---|---|
| `id` | uuid | PK, `DEFAULT gen_random_uuid()` | Empresa (tenant). |
| `legal_name` | text | NOT NULL | Razón social. |
| `trade_name` | text | | Nombre fantasia. |
| `cnpj` | varchar(18) | UNIQUE | CNPJ. |
| `email` | citext | NOT NULL | Email principal. |
| `phone` | varchar(20) | | Teléfono/WhatsApp. |
| `address_street`, `address_number`, `address_complement`, `address_neighborhood`, `address_city`, `address_state`, `address_zip_code` | text / varchar | | Dirección (misma estructura que en `contacts` y `properties`; no se normaliza en tabla propia en Etapa 1). |
| `creci_juridico` | varchar(20) | | CRECI jurídico. |
| `logo_storage_path` | text | | Ruta del logo en Storage. |
| `settings` | jsonb | `DEFAULT '{}'` | Configuración (colores, comisiones por defecto). Ver §1.2. |
| `status` | company_status | NOT NULL, `DEFAULT 'active'` | |
| `created_at`, `updated_at` | timestamptz | NOT NULL, `DEFAULT now()` | |

### 3.2 `profiles`

Un perfil por usuario de Supabase Auth. `id` es la FK a `auth.users(id)`.

| Columna | Tipo | Restricción | Descripción |
|---|---|---|---|
| `id` | uuid | PK, REFERENCES `auth.users(id)` ON DELETE CASCADE | Usuario de Auth. |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` | Empresa a la que pertenece. |
| `full_name` | text | NOT NULL | |
| `email` | citext | NOT NULL | Copia del email de Auth (para listados). |
| `phone` | varchar(20) | | |
| `avatar_storage_path` | text | | |
| `job_title` | text | | Cargo. |
| `preferences` | jsonb | `DEFAULT '{}'` | Preferencias de UI. |
| `status` | profile_status | NOT NULL, `DEFAULT 'invited'` | `invited` hasta el primer acceso. |
| `last_login_at` | timestamptz | | |
| `created_at`, `updated_at` | timestamptz | NOT NULL, `DEFAULT now()` | |

> Un usuario pertenece a **una** empresa en Etapa 1. Multi-empresa por usuario queda para Etapa 2 (tabla puente `profile_companies`).

### 3.3 `roles`

Roles por empresa (p. ej. `admin`, `broker`, `assistant`, `financial`, `appraiser`).

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `name` | text | NOT NULL |
| `description` | text | |
| `is_system` | boolean | NOT NULL, `DEFAULT false` — roles del sistema, no editables |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

UNIQUE (`company_id`, `name`).

### 3.4 `user_roles`

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `user_id` | uuid | NOT NULL, REFERENCES `profiles(id)` ON DELETE CASCADE |
| `role_id` | uuid | NOT NULL, REFERENCES `roles(id)` ON DELETE CASCADE |
| `assigned_by` | uuid | REFERENCES `profiles(id)` |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

UNIQUE (`company_id`, `user_id`, `role_id`). Un usuario puede tener varios roles.

> **Permisos:** en Etapa 1 los permisos se derivan del rol en la aplicación (p. ej. `admin` lo puede todo, `broker` solo sus captaciones). La tabla `role_permissions` (permiso granular por rol) se añade en Etapa 2; no se inventa aquí un catálogo de permisos sin validar con el negocio.

**Relaciones:** `companies` 1—N `profiles`; `companies` 1—N `roles`; `profiles` N—M `roles` vía `user_roles`.

---

## 4. CRM

### 4.1 `contacts`

Persona o empresa. El `responsible_broker_id` es el corretor responsable del contacto.

| Columna | Tipo | Restricción | Descripción |
|---|---|---|---|
| `id` | uuid | PK | |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` | |
| `type` | contact_type | NOT NULL, `DEFAULT 'person'` | `person` \| `company` |
| `full_name` | text | NOT NULL | Nombre o razón social. |
| `cpf` | varchar(14) | | Solo persona. UNIQUE por empresa (ver nota). |
| `cnpj` | varchar(18) | | Solo empresa. UNIQUE por empresa. |
| `rg` | varchar(20) | | Solo persona. |
| `birth_date` | date | | Solo persona. |
| `marital_status` | marital_status | | Solo persona. |
| `profession` | text | | |
| `phone` | varchar(20) | | |
| `whatsapp` | varchar(20) | | Puede diferir del teléfono. |
| `email` | citext | | |
| `address_street`, `address_number`, `address_complement`, `address_neighborhood`, `address_city`, `address_state`, `address_zip_code` | text / varchar | | Dirección. |
| `origin` | contact_origin | | Origen del contacto. |
| `responsible_broker_id` | uuid | REFERENCES `brokers(id)` | Corretor responsable. |
| `status` | contact_status | NOT NULL, `DEFAULT 'prospect'` | |
| `consent_lgpd_at` | timestamptz | | Consentimiento LGPD. |
| `consent_lgpd_source` | text | | Origen del consentimiento. |
| `notes` | text | | |
| `created_at`, `updated_at` | timestamptz | NOT NULL | |

UNIQUE parcial: (`company_id`, `cpf`) WHERE `cpf IS NOT NULL`; (`company_id`, `cnpj`) WHERE `cnpj IS NOT NULL`. CHECK: `type = 'person'` no exige CNPJ y viceversa (validación en aplicación; en BD solo se exige `full_name`).

### 4.2 `contact_profiles`

Una persona puede tener varios papeles a la vez (propietario y comprador, por ejemplo).

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `contact_id` | uuid | NOT NULL, REFERENCES `contacts(id)` ON DELETE CASCADE |
| `role` | contact_role | NOT NULL |
| `notes` | text | |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

UNIQUE (`company_id`, `contact_id`, `role`).

### 4.3 `contact_documents`

| Columna | Tipo | Restricción | Descripción |
|---|---|---|---|
| `id` | uuid | PK | |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` | |
| `contact_id` | uuid | NOT NULL, REFERENCES `contacts(id)` ON DELETE CASCADE | |
| `document_type` | text | NOT NULL | `rg`, `cpf`, `cnpj`, `proof_of_address`, `proof_of_income`, `other` (texto libre controlado en app). |
| `file_name` | text | NOT NULL | |
| `storage_path` | text | NOT NULL | Ruta en Supabase Storage. |
| `mime_type` | text | | |
| `file_size_bytes` | bigint | | |
| `verified_at` | timestamptz | | Verificación del documento. |
| `verified_by` | uuid | REFERENCES `profiles(id)` | |
| `created_at`, `updated_at` | timestamptz | NOT NULL | |

### 4.4 `contact_interactions`

Historial de contacto. `next_contact_at` y `next_contact_reason` implementan el seguimiento a 30/60/90 días (la fecha se calcula en la aplicación al registrar la interacción).

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `contact_id` | uuid | NOT NULL, REFERENCES `contacts(id)` ON DELETE CASCADE |
| `user_id` | uuid | REFERENCES `profiles(id)` — quien registró |
| `type` | interaction_type | NOT NULL |
| `channel` | interaction_channel | |
| `subject` | text | |
| `notes` | text | NOT NULL (contenido de la interacción) |
| `occurred_at` | timestamptz | NOT NULL, `DEFAULT now()` |
| `next_contact_at` | timestamptz | Próximo contacto (30/60/90 días) |
| `next_contact_reason` | text | |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

### 4.5 `contact_tasks`

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `contact_id` | uuid | REFERENCES `contacts(id)` ON DELETE CASCADE |
| `assigned_to` | uuid | REFERENCES `profiles(id)` |
| `created_by` | uuid | REFERENCES `profiles(id)` |
| `title` | text | NOT NULL |
| `description` | text | |
| `due_at` | timestamptz | |
| `priority` | task_priority | NOT NULL, `DEFAULT 'medium'` |
| `status` | task_status | NOT NULL, `DEFAULT 'pending'` |
| `completed_at` | timestamptz | |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

**Relaciones:** `contacts` 1—N `contact_profiles`, `contact_documents`, `contact_interactions`, `contact_tasks`; `contacts` N—1 `brokers` (responsable).

---

## 5. Inmuebles y captaciones

### 5.1 `properties`

| Columna | Tipo | Restricción | Descripción |
|---|---|---|---|
| `id` | uuid | PK | |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` | |
| `code` | varchar(20) | NOT NULL | Código único del inmueble (p. ej. `APT-0001`). UNIQUE (`company_id`, `code`). |
| `title` | text | NOT NULL | Título del anuncio. |
| `description` | text | | |
| `type` | property_type | NOT NULL | |
| `purpose` | property_purpose | NOT NULL | `sale` \| `rent` \| `sale_and_rent` \| `administration` \| `appraisal` \| `capture` |
| `status` | property_status | NOT NULL, `DEFAULT 'capture'` | |
| `condition` | property_condition | | |
| `owner_id` | uuid | REFERENCES `contacts(id)` | Propietario (perfil `owner`). |
| `address_street`, `address_number`, `address_complement`, `address_neighborhood`, `address_city`, `address_state`, `address_zip_code` | text / varchar | | `address_city` por defecto `Campo Grande`, `address_state` `MS` (valores por defecto en app). |
| `latitude`, `longitude` | numeric(10,7) | | Geolocalización. |
| `registration_number` | varchar(50) | | Matrícula del inmueble. |
| `iptu_number` | varchar(50) | | Inscripción IPTU. |
| `iptu_value` | numeric(14,2) | | Valor IPTU. |
| `total_area_m2` | numeric(10,2) | | Área total. |
| `built_area_m2` | numeric(10,2) | | Área construida. |
| `bedrooms` | smallint | `DEFAULT 0`, CHECK `>= 0` | Dormitorios. |
| `suites` | smallint | `DEFAULT 0`, CHECK `>= 0` | |
| `bathrooms` | smallint | `DEFAULT 0`, CHECK `>= 0` | |
| `garages` | smallint | `DEFAULT 0`, CHECK `>= 0` | Vagas. |
| `features` | jsonb | `DEFAULT '{}'` | Características variables. Ver §1.2. |
| `sale_price` | numeric(14,2) | | Precio de venta. |
| `rent_price` | numeric(14,2) | | Precio de alquiler mensual. |
| `condo_fee` | numeric(14,2) | | Condomínio. |
| `negotiation_terms` | jsonb | `DEFAULT '{}'` | Condiciones de negociación. |
| `created_at`, `updated_at` | timestamptz | NOT NULL | |

CHECK: si `purpose` incluye venta, `sale_price` debe informarse antes de publicar (validación en app; no CHECK rígido en BD para permitir captaciones en curso).

### 5.2 `property_media`

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `property_id` | uuid | NOT NULL, REFERENCES `properties(id)` ON DELETE CASCADE |
| `media_type` | text | NOT NULL — `photo` \| `video` \| `floor_plan` \| `document` |
| `storage_path` | text | NOT NULL |
| `file_name` | text | |
| `mime_type` | text | |
| `sort_order` | integer | NOT NULL, `DEFAULT 0` |
| `is_cover` | boolean | NOT NULL, `DEFAULT false` |
| `caption` | text | |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

### 5.3 `property_history`

Registro de cambios relevantes del inmueble (precio, estado, propietario). Complementa a `audit_log` con lectura de negocio.

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `property_id` | uuid | NOT NULL, REFERENCES `properties(id)` ON DELETE CASCADE |
| `user_id` | uuid | REFERENCES `profiles(id)` |
| `event_type` | text | NOT NULL — `price_change`, `status_change`, `owner_change`, `note`, `other` |
| `description` | text | NOT NULL |
| `old_value`, `new_value` | text | Valores anterior/nuevo (texto para flexibilidad) |
| `occurred_at` | timestamptz | NOT NULL, `DEFAULT now()` |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

### 5.4 `captures`

Captación de un inmueble por un corretor: autorización del propietario, exclusividad, duración y comisión.

| Columna | Tipo | Restricción | Descripción |
|---|---|---|---|
| `id` | uuid | PK | |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` | |
| `property_id` | uuid | NOT NULL, REFERENCES `properties(id)` | |
| `broker_id` | uuid | NOT NULL, REFERENCES `brokers(id)` | Corretor captador. |
| `owner_id` | uuid | NOT NULL, REFERENCES `contacts(id)` | Propietario que autoriza. |
| `capture_date` | date | NOT NULL | |
| `start_date`, `end_date` | date | | Vigencia. |
| `exclusivity` | capture_exclusivity | NOT NULL, `DEFAULT 'non_exclusive'` | |
| `commission_percent` | numeric(5,2) | CHECK `>= 0 AND <= 100` | % de comisión pactada. **No se fija un valor por defecto en el modelo**: lo define la empresa por captación. |
| `authorization_storage_path` | text | | Autorización firmada (PDF/imagen). |
| `terms` | text | | Términos de la captación. |
| `status` | capture_status | NOT NULL, `DEFAULT 'active'` | |
| `created_at`, `updated_at` | timestamptz | NOT NULL | |

**Relaciones:** `properties` N—1 `contacts` (owner); `properties` 1—N `property_media`, `property_history`, `captures`; `captures` N—1 `brokers`.

---

## 6. Contratos

### 6.1 `contract_templates`

Plantillas editables y versionadas. Editar una plantilla crea una nueva versión; los contratos ya generados no cambian.

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `name` | text | NOT NULL |
| `category` | text | NOT NULL — `sale`, `rent`, `administration`, `capture`, `service`, `other` |
| `body` | text | NOT NULL — texto con marcadores `{{campo}}` |
| `fields_schema` | jsonb | NOT NULL, `DEFAULT '[]'` — campos editables |
| `version` | integer | NOT NULL, `DEFAULT 1` |
| `status` | contract_template_status | NOT NULL, `DEFAULT 'active'` |
| `created_by` | uuid | REFERENCES `profiles(id)` |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

UNIQUE (`company_id`, `name`, `version`).

### 6.2 `contracts`

| Columna | Tipo | Restricción | Descripción |
|---|---|---|---|
| `id` | uuid | PK | |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` | |
| `template_id` | uuid | REFERENCES `contract_templates(id)` | Plantilla de origen (puede ser nula si es contrato libre). |
| `template_version` | integer | | Versión usada. |
| `property_id` | uuid | REFERENCES `properties(id)` | |
| `owner_id` | uuid | REFERENCES `contacts(id)` | Propietario. |
| `client_id` | uuid | REFERENCES `contacts(id)` | Cliente (comprador/inquilino). |
| `broker_id` | uuid | REFERENCES `brokers(id)` | |
| `rental_contract_id` | uuid | REFERENCES `rental_contracts(id)` | Si el contrato respalda un alquiler. |
| `title` | text | NOT NULL | |
| `data` | jsonb | NOT NULL, `DEFAULT '{}'` | Datos rellenados según la plantilla. |
| `status` | contract_status | NOT NULL, `DEFAULT 'draft'` | |
| `signed_at` | timestamptz | | |
| `pdf_storage_path` | text | | PDF generado. |
| `signed_pdf_storage_path` | text | | PDF firmado. |
| `created_by` | uuid | REFERENCES `profiles(id)` | |
| `created_at`, `updated_at` | timestamptz | NOT NULL | |

### 6.3 `contract_versions`

Cada guardado relevante del contrato genera una versión inmutable (historial + PDF por versión).

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `contract_id` | uuid | NOT NULL, REFERENCES `contracts(id)` ON DELETE CASCADE |
| `version_number` | integer | NOT NULL |
| `data` | jsonb | NOT NULL — instantánea de `contracts.data` |
| `pdf_storage_path` | text | PDF de esa versión |
| `signature_status` | signature_status | NOT NULL, `DEFAULT 'pending'` |
| `created_by` | uuid | REFERENCES `profiles(id)` |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

UNIQUE (`contract_id`, `version_number`).

**Relaciones:** `contract_templates` 1—N `contracts`; `contracts` 1—N `contract_versions`.

---

## 7. Visitas

### 7.1 `visits`

| Columna | Tipo | Restricción | Descripción |
|---|---|---|---|
| `id` | uuid | PK | |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` | |
| `property_id` | uuid | NOT NULL, REFERENCES `properties(id)` | |
| `client_id` | uuid | NOT NULL, REFERENCES `contacts(id)` | Cliente visitante. |
| `broker_id` | uuid | NOT NULL, REFERENCES `brokers(id)` | Corretor acompañante. |
| `scheduled_at` | timestamptz | NOT NULL | Fecha y hora. |
| `duration_minutes` | integer | CHECK `> 0` | Duración prevista/real. |
| `status` | visit_status | NOT NULL, `DEFAULT 'scheduled'` | |
| `outcome` | visit_outcome | | Resultado. |
| `interest_level` | visit_interest_level | | Nivel de interés. |
| `proposal_value` | numeric(14,2) | | Propuesta, si la hubo. |
| `feedback` | text | | Opinión del cliente. |
| `next_action` | text | | Próxima acción. |
| `next_action_at` | timestamptz | | Fecha de la próxima acción. |
| `created_by` | uuid | REFERENCES `profiles(id)` | |
| `created_at`, `updated_at` | timestamptz | NOT NULL | |

---

## 8. Alquileres

### 8.1 `rental_contracts`

| Columna | Tipo | Restricción | Descripción |
|---|---|---|---|
| `id` | uuid | PK | |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` | |
| `property_id` | uuid | NOT NULL, REFERENCES `properties(id)` | |
| `owner_id` | uuid | NOT NULL, REFERENCES `contacts(id)` | Propietario. |
| `tenant_id` | uuid | NOT NULL, REFERENCES `contacts(id)` | Inquilino. |
| `broker_id` | uuid | REFERENCES `brokers(id)` | |
| `contract_id` | uuid | REFERENCES `contracts(id)` | Contrato documental asociado. |
| `start_date`, `end_date` | date | NOT NULL | Vigencia. |
| `monthly_value` | numeric(14,2) | NOT NULL, CHECK `> 0` | Alquiler mensual. |
| `due_day` | smallint | NOT NULL, CHECK `due_day BETWEEN 1 AND 31` | Día de vencimiento. |
| `guarantee_type` | guarantee_type | NOT NULL, `DEFAULT 'none'` | |
| `guarantee_details` | text | | Datos de la garantía. |
| `admin_commission_percent` | numeric(5,2) | CHECK `>= 0 AND <= 100` | % de comisión de administración. Sin valor por defecto en el modelo. |
| `adjustment_index` | text | | Índice de reajuste (p. ej. IPCA, IGPM) — texto libre, sin imponer un índice. |
| `adjustment_period_months` | smallint | | Periodicidad del reajuste en meses. |
| `fine_percent` | numeric(5,2) | | Multa por atraso (%). |
| `interest_percent_monthly` | numeric(5,2) | | Interés moratorio mensual (%). |
| `status` | rental_contract_status | NOT NULL, `DEFAULT 'draft'` | |
| `created_at`, `updated_at` | timestamptz | NOT NULL | |

CHECK (`start_date < end_date`).

### 8.2 `rent_charges`

Un cargo por mes de alquiler. Es la obligación; el pago es otra tabla.

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `rental_contract_id` | uuid | NOT NULL, REFERENCES `rental_contracts(id)` |
| `reference_month` | varchar(7) | NOT NULL — `YYYY-MM` |
| `due_date` | date | NOT NULL |
| `expected_value` | numeric(14,2) | NOT NULL — valor esperado |
| `paid_value` | numeric(14,2) | NOT NULL, `DEFAULT 0` — valor pagado acumulado |
| `fine_value` | numeric(14,2) | NOT NULL, `DEFAULT 0` |
| `interest_value` | numeric(14,2) | NOT NULL, `DEFAULT 0` |
| `correction_value` | numeric(14,2) | NOT NULL, `DEFAULT 0` — corrección monetaria |
| `discount_value` | numeric(14,2) | NOT NULL, `DEFAULT 0` |
| `status` | rent_charge_status | NOT NULL, `DEFAULT 'pending'` |
| `days_late` | integer | NOT NULL, `DEFAULT 0` — calculado en app/job |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

UNIQUE (`rental_contract_id`, `reference_month`).

### 8.3 `rent_payments`

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `rent_charge_id` | uuid | NOT NULL, REFERENCES `rent_charges(id)` |
| `rental_contract_id` | uuid | NOT NULL, REFERENCES `rental_contracts(id)` |
| `paid_at` | timestamptz | NOT NULL |
| `value` | numeric(14,2) | NOT NULL, CHECK `> 0` |
| `payment_method` | payment_method | |
| `reference` | text | Referencia/comprobante |
| `received_by` | uuid | REFERENCES `profiles(id)` |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

### 8.4 `rent_receipts`

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `rent_payment_id` | uuid | NOT NULL, REFERENCES `rent_payments(id)` |
| `receipt_number` | varchar(30) | NOT NULL |
| `issued_at` | timestamptz | NOT NULL, `DEFAULT now()` |
| `pdf_storage_path` | text | |
| `status` | rent_receipt_status | NOT NULL, `DEFAULT 'issued'` |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

UNIQUE (`company_id`, `receipt_number`).

### 8.5 `owner_settlements`

Liquidación al propietario: lo pagado por el inquilino menos comisión y gastos = neto a transferir.

| Columna | Tipo | Restricción | Descripción |
|---|---|---|---|
| `id` | uuid | PK | |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` | |
| `rental_contract_id` | uuid | NOT NULL, REFERENCES `rental_contracts(id)` | |
| `owner_id` | uuid | NOT NULL, REFERENCES `contacts(id)` | |
| `reference_month` | varchar(7) | NOT NULL — `YYYY-MM` | |
| `tenant_paid_value` | numeric(14,2) | NOT NULL | Pagado por el inquilino. |
| `commission_value` | numeric(14,2) | NOT NULL, `DEFAULT 0` | Comisión retenida. |
| `expenses_value` | numeric(14,2) | NOT NULL, `DEFAULT 0` | Gastos descontados. |
| `net_value` | numeric(14,2) | NOT NULL | Neto a transferir. CHECK `net_value = tenant_paid_value - commission_value - expenses_value` (o validación en app si se prefiere flexibilidad). |
| `transfer_date` | date | | Fecha de transferencia. |
| `status` | settlement_status | NOT NULL, `DEFAULT 'pending'` | |
| `financial_transaction_id` | uuid | REFERENCES `financial_transactions(id)` | Transacción de repasse (evita doble conteo, §1.4). |
| `created_at`, `updated_at` | timestamptz | NOT NULL | |

UNIQUE (`rental_contract_id`, `reference_month`).

**Relaciones:** `rental_contracts` 1—N `rent_charges`; `rent_charges` 1—N `rent_payments`; `rent_payments` 1—N `rent_receipts`; `rental_contracts` 1—N `owner_settlements`.

---

## 9. Inspecciones (vistoria de entrada/salida)

### 9.1 `inspections`

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `property_id` | uuid | NOT NULL, REFERENCES `properties(id)` |
| `rental_contract_id` | uuid | REFERENCES `rental_contracts(id)` |
| `type` | inspection_type | NOT NULL |
| `inspector_id` | uuid | REFERENCES `profiles(id)` |
| `inspection_date` | timestamptz | NOT NULL |
| `status` | inspection_status | NOT NULL, `DEFAULT 'scheduled'` |
| `general_notes` | text | |
| `pdf_storage_path` | text | Laudo/informe en PDF. |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

### 9.2 `inspection_items`

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `inspection_id` | uuid | NOT NULL, REFERENCES `inspections(id)` ON DELETE CASCADE |
| `room` | text | NOT NULL — ambiente (sala, cocina, dormitorio…) |
| `element` | text | NOT NULL — elemento (pared, piso, puerta, grifo…) |
| `condition` | item_condition | NOT NULL |
| `description` | text | |
| `photo_storage_paths` | text[] | NOT NULL, `DEFAULT '{}'` — rutas de fotos en Storage |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

---

## 10. Reparaciones e inversiones

### 10.1 `repair_projects`

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `property_id` | uuid | NOT NULL, REFERENCES `properties(id)` |
| `owner_id` | uuid | REFERENCES `contacts(id)` — quien autoriza/paga |
| `rental_contract_id` | uuid | REFERENCES `rental_contracts(id)` |
| `title` | text | NOT NULL |
| `description` | text | |
| `status` | repair_status | NOT NULL, `DEFAULT 'planned'` |
| `estimated_value` | numeric(14,2) | |
| `actual_value` | numeric(14,2) | |
| `start_date`, `end_date` | date | |
| `created_by` | uuid | REFERENCES `profiles(id)` |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

### 10.2 `repair_items`

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `repair_project_id` | uuid | NOT NULL, REFERENCES `repair_projects(id)` ON DELETE CASCADE |
| `description` | text | NOT NULL |
| `quantity` | numeric(10,2) | NOT NULL, `DEFAULT 1` |
| `unit_value` | numeric(14,2) | |
| `total_value` | numeric(14,2) | |
| `status` | repair_item_status | NOT NULL, `DEFAULT 'pending'` |
| `supplier_id` | uuid | REFERENCES `contacts(id)` — proveedor (perfil `supplier`) |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

### 10.3 `repair_quotes`

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `repair_project_id` | uuid | NOT NULL, REFERENCES `repair_projects(id)` ON DELETE CASCADE |
| `supplier_id` | uuid | REFERENCES `contacts(id)` |
| `value` | numeric(14,2) | NOT NULL |
| `valid_until` | date | |
| `document_storage_path` | text | Presupuesto en PDF |
| `status` | quote_status | NOT NULL, `DEFAULT 'pending'` |
| `notes` | text | |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

### 10.4 `repair_payments`

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `repair_project_id` | uuid | NOT NULL, REFERENCES `repair_projects(id)` |
| `paid_at` | timestamptz | NOT NULL |
| `value` | numeric(14,2) | NOT NULL, CHECK `> 0` |
| `payment_method` | payment_method | |
| `paid_by` | uuid | REFERENCES `profiles(id)` |
| `financial_transaction_id` | uuid | REFERENCES `financial_transactions(id)` — evita doble conteo |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

### 10.5 `reimbursement_agreements`

Acuerdo de reembolso de lo invertido (p. ej. el propietario reembolsa una reforma, o se descuenta del alquiler).

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `repair_project_id` | uuid | NOT NULL, REFERENCES `repair_projects(id)` |
| `rental_contract_id` | uuid | REFERENCES `rental_contracts(id)` |
| `invested_value` | numeric(14,2) | NOT NULL |
| `reimbursed_value` | numeric(14,2) | NOT NULL, `DEFAULT 0` |
| `balance_value` | numeric(14,2) | NOT NULL — saldo pendiente |
| `expected_recovery_date` | date | Fecha prevista de recuperación |
| `status` | reimbursement_status | NOT NULL, `DEFAULT 'active'` |
| `terms` | text | |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

---

## 11. Corretores y comisiones

### 11.1 `brokers`

Un corretor es un usuario (`profiles`) con CRECI. No todo usuario es corretor.

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `user_id` | uuid | NOT NULL, REFERENCES `profiles(id)` |
| `creci` | varchar(20) | NOT NULL |
| `creci_state` | varchar(2) | NOT NULL, `DEFAULT 'MS'` |
| `specialties` | text[] | NOT NULL, `DEFAULT '{}'` — `sale`, `rent`, `appraisal`, `rural`, `commercial`… |
| `status` | broker_status | NOT NULL, `DEFAULT 'active'` |
| `hired_at` | date | |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

UNIQUE (`company_id`, `user_id`); UNIQUE (`company_id`, `creci`, `creci_state`).

### 11.2 `commissions`

| Columna | Tipo | Restricción | Descripción |
|---|---|---|---|
| `id` | uuid | PK | |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` | |
| `broker_id` | uuid | NOT NULL, REFERENCES `brokers(id)` | |
| `commission_rule_id` | uuid | REFERENCES `commission_rules(id)` | Regla aplicada. |
| `source_type` | text | NOT NULL — `sale`, `rent`, `capture`, `administration`, `referral` | Origen de la comisión. |
| `source_id` | uuid | NOT NULL | ID del origen (contrato, captación…). Se resuelve en app según `source_type`. |
| `base_value` | numeric(14,2) | NOT NULL | Base de cálculo. |
| `percent` | numeric(5,2) | NOT NULL, CHECK `>= 0 AND <= 100` | |
| `value` | numeric(14,2) | NOT NULL | Comisión resultante. |
| `status` | commission_status | NOT NULL, `DEFAULT 'pending'` | |
| `paid_at` | timestamptz | | |
| `financial_transaction_id` | uuid | REFERENCES `financial_transactions(id)` | Pago de la comisión (evita doble conteo). |
| `created_at`, `updated_at` | timestamptz | NOT NULL | |

### 11.3 `commission_rules`

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `name` | text | NOT NULL |
| `type` | commission_rule_type | NOT NULL |
| `percent` | numeric(5,2) | NOT NULL, CHECK `>= 0 AND <= 100` |
| `min_value` | numeric(14,2) | Piso, si aplica |
| `max_value` | numeric(14,2) | Techo, si aplica |
| `is_active` | boolean | NOT NULL, `DEFAULT true` |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

UNIQUE (`company_id`, `name`).

---

## 12. Tasaciones y PTAM

### 12.1 `valuations`

| Columna | Tipo | Restricción | Descripción |
|---|---|---|---|
| `id` | uuid | PK | |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` | |
| `property_id` | uuid | REFERENCES `properties(id)` | |
| `requester_id` | uuid | NOT NULL, REFERENCES `contacts(id)` | Solicitante. |
| `appraiser_id` | uuid | REFERENCES `brokers(id)` | Tasador (corretor avaliador). |
| `purpose` | valuation_purpose | NOT NULL | Finalidad. |
| `method` | valuation_method | NOT NULL, `DEFAULT 'comparative'` | |
| `market_data` | jsonb | `DEFAULT '{}'` | Datos de mercado de referencia. |
| `conclusion_value` | numeric(14,2) | | Valor concluido. |
| `conclusion_notes` | text | | Fundamentación. |
| `status` | valuation_status | NOT NULL, `DEFAULT 'requested'` | |
| `pdf_storage_path` | text | | PTAM / laudo en PDF. |
| `requested_at` | timestamptz | NOT NULL, `DEFAULT now()` | |
| `delivered_at` | timestamptz | | |
| `created_at`, `updated_at` | timestamptz | NOT NULL | |

### 12.2 `comparables`

Inmuebles comparables usados en la tasación. Filtrables por barrio, tipo, área, dormitorios, estado, valor y fecha.

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `valuation_id` | uuid | REFERENCES `valuations(id)` ON DELETE CASCADE — nulo si es comparable de biblioteca general |
| `property_id` | uuid | REFERENCES `properties(id)` — si el comparable es un inmueble de la base |
| `source` | comparable_source | NOT NULL |
| `address_neighborhood` | text | |
| `address_city` | text | |
| `type` | property_type | |
| `total_area_m2` | numeric(10,2) | |
| `built_area_m2` | numeric(10,2) | |
| `bedrooms` | smallint | |
| `condition` | property_condition | |
| `value` | numeric(14,2) | NOT NULL |
| `value_per_m2` | numeric(14,2) | |
| `reference_date` | date | Fecha del dato |
| `source_url` | text | |
| `notes` | text | |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

Índices en (`company_id`, `address_neighborhood`), (`company_id`, `type`), (`company_id`, `value`), (`company_id`, `reference_date`) para los filtros del PTAM.

### 12.3 `valuation_items`

Memoria de cálculo: cada línea del cálculo de la tasación.

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `valuation_id` | uuid | NOT NULL, REFERENCES `valuations(id)` ON DELETE CASCADE |
| `comparable_id` | uuid | REFERENCES `comparables(id)` |
| `description` | text | NOT NULL |
| `factor` | numeric(10,4) | Factor de ajuste |
| `adjusted_value` | numeric(14,2) | Valor ajustado |
| `sort_order` | integer | NOT NULL, `DEFAULT 0` |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

---

## 13. Pericia judicial

### 13.1 `judicial_cases`

| Columna | Tipo | Restricción | Descripción |
|---|---|---|---|
| `id` | uuid | PK | |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` | |
| `case_number` | varchar(50) | NOT NULL | Número del proceso. UNIQUE (`company_id`, `case_number`). |
| `court` | text | | Tribunal. |
| `vara` | text | | Vara. |
| `comarca` | text | | Comarca. |
| `plaintiff_id` | uuid | REFERENCES `contacts(id)` | Parte demandante. |
| `defendant_id` | uuid | REFERENCES `contacts(id)` | Parte demandada. |
| `plaintiff_lawyer_id` | uuid | REFERENCES `contacts(id)` — perfil `lawyer` | |
| `defendant_lawyer_id` | uuid | REFERENCES `contacts(id)` — perfil `lawyer` | |
| `expert_id` | uuid | REFERENCES `brokers(id)` | Perito designado. |
| `appointment_date` | date | | Fecha de nombramiento. |
| `object` | text | NOT NULL | Objeto de la pericia. |
| `fees_value` | numeric(14,2) | | Honorarios. |
| `fees_status` | financial_status | | Estado de los honorarios. |
| `report_storage_path` | text | | Laudo pericial (PDF). |
| `status` | case_status | NOT NULL, `DEFAULT 'active'` | |
| `created_at`, `updated_at` | timestamptz | NOT NULL | |

> Las partes y abogados son `contacts` con perfil `lawyer` donde corresponda; no se crea una tabla de partes separada en Etapa 1.

### 13.2 `case_questions`

Quesitos (preguntas) del proceso.

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `judicial_case_id` | uuid | NOT NULL, REFERENCES `judicial_cases(id)` ON DELETE CASCADE |
| `asked_by` | case_role | NOT NULL — quién formuló el quesito |
| `question_text` | text | NOT NULL |
| `answer_text` | text | |
| `status` | question_status | NOT NULL, `DEFAULT 'pending'` |
| `sort_order` | integer | NOT NULL, `DEFAULT 0` |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

### 13.3 `case_proceedings`

Andamientos del proceso.

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `judicial_case_id` | uuid | NOT NULL, REFERENCES `judicial_cases(id)` ON DELETE CASCADE |
| `type` | proceeding_type | NOT NULL |
| `description` | text | NOT NULL |
| `occurred_at` | timestamptz | NOT NULL |
| `deadline_at` | timestamptz | Plazo asociado, si lo hay |
| `document_storage_path` | text | |
| `created_by` | uuid | REFERENCES `profiles(id)` |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

### 13.4 `case_diligences`

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `judicial_case_id` | uuid | NOT NULL, REFERENCES `judicial_cases(id)` ON DELETE CASCADE |
| `type` | diligence_type | NOT NULL |
| `description` | text | |
| `scheduled_at` | timestamptz | |
| `done_at` | timestamptz | |
| `status` | diligence_status | NOT NULL, `DEFAULT 'scheduled'` |
| `property_id` | uuid | REFERENCES `properties(id)` — inmueble objeto de la diligencia |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

---

## 14. Finanzas

### 14.1 `accounts`

Cuentas de caja/banco de la empresa.

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `name` | text | NOT NULL |
| `type` | account_type | NOT NULL |
| `bank_name` | text | |
| `initial_balance` | numeric(14,2) | NOT NULL, `DEFAULT 0` |
| `is_active` | boolean | NOT NULL, `DEFAULT true` |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

### 14.2 `financial_categories`

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `name` | text | NOT NULL |
| `type` | financial_category_type | NOT NULL |
| `parent_id` | uuid | REFERENCES `financial_categories(id)` — subcategorías |
| `is_system` | boolean | NOT NULL, `DEFAULT false` |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

UNIQUE (`company_id`, `name`, `parent_id`).

### 14.3 `financial_transactions`

Fuente de verdad de caja. Ver la regla anti-doble-conteo en §1.4.

| Columna | Tipo | Restricción | Descripción |
|---|---|---|---|
| `id` | uuid | PK | |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` | |
| `account_id` | uuid | NOT NULL, REFERENCES `accounts(id)` | |
| `category_id` | uuid | REFERENCES `financial_categories(id)` | |
| `transaction_type` | transaction_type | NOT NULL | `receivable` \| `payable` \| `income` \| `expense` |
| `money_type` | money_type | NOT NULL, `DEFAULT 'own'` | `own` (propio) \| `third_party` (dinero de clientes/propietarios). |
| `description` | text | NOT NULL | |
| `value` | numeric(14,2) | NOT NULL, CHECK `> 0` | |
| `due_date` | date | | Vencimiento. |
| `paid_at` | timestamptz | | Fecha de pago/recebimento. |
| `status` | financial_status | NOT NULL, `DEFAULT 'pending'` | |
| `related_entity_type` | text | | Tipo de entidad relacionada (`rental_contract`, `commission`, `repair_project`…). |
| `related_entity_id` | uuid | | ID de la entidad relacionada. |
| `contact_id` | uuid | REFERENCES `contacts(id)` | Contraparte. |
| `currency` | varchar(3) | NOT NULL, `DEFAULT 'BRL'` | |
| `created_by` | uuid | REFERENCES `profiles(id)` | |
| `created_at`, `updated_at` | timestamptz | NOT NULL | |

> `related_entity_type` + `related_entity_id` es una referencia polimórfica deliberada: las transacciones pueden originarse en muchos módulos. La integridad se garantiza en la aplicación y con las FK inversas (`owner_settlements.financial_transaction_id`, `commissions.financial_transaction_id`, `repair_payments.financial_transaction_id`), que apuntan desde el origen hacia la transacción única.

### 14.4 `monthly_results`

Resumen mensual derivado por empresa (no fuente de verdad; se recalcula).

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `reference_month` | varchar(7) | NOT NULL — `YYYY-MM` |
| `total_income` | numeric(14,2) | NOT NULL, `DEFAULT 0` — ingresos propios |
| `total_expense` | numeric(14,2) | NOT NULL, `DEFAULT 0` — gastos propios |
| `total_third_party_in` | numeric(14,2) | NOT NULL, `DEFAULT 0` — entradas de terceros |
| `total_third_party_out` | numeric(14,2) | NOT NULL, `DEFAULT 0` — salidas a terceros |
| `net_result` | numeric(14,2) | NOT NULL, `DEFAULT 0` — resultado propio |
| `calculated_at` | timestamptz | NOT NULL, `DEFAULT now()` |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

UNIQUE (`company_id`, `reference_month`).

---

## 15. Portal público

### 15.1 `listings`

Un anuncio publicado es una vista de un inmueble; el inmueble sigue siendo la fuente de verdad.

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `property_id` | uuid | NOT NULL, REFERENCES `properties(id)` |
| `status` | listing_status | NOT NULL, `DEFAULT 'draft'` |
| `is_featured` | boolean | NOT NULL, `DEFAULT false` — destacado |
| `priority` | integer | NOT NULL, `DEFAULT 0` — orden de exhibición |
| `public_title` | text | Título público (puede diferir del interno) |
| `public_description` | text | Descripción pública (sin datos del propietario) |
| `seo_data` | jsonb | `DEFAULT '{}'` |
| `published_at` | timestamptz | |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

UNIQUE (`property_id`) — un inmueble, un anuncio activo en Etapa 1.

### 15.2 `listing_stats`

Estadísticas del anuncio. Se actualiza por eventos; no es auditoría.

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `listing_id` | uuid | NOT NULL, REFERENCES `listings(id)` ON DELETE CASCADE |
| `views_count` | integer | NOT NULL, `DEFAULT 0` |
| `contacts_count` | integer | NOT NULL, `DEFAULT 0` |
| `favorites_count` | integer | NOT NULL, `DEFAULT 0` |
| `last_viewed_at` | timestamptz | |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

UNIQUE (`listing_id`).

### 15.3 `listing_inquiries`

Consultas recibidas desde el portal (visitante no autenticado).

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `listing_id` | uuid | NOT NULL, REFERENCES `listings(id)` |
| `contact_id` | uuid | REFERENCES `contacts(id)` — si se crea el contacto en el CRM |
| `visitor_name` | text | NOT NULL |
| `visitor_email` | citext | |
| `visitor_phone` | varchar(20) | |
| `message` | text | |
| `status` | inquiry_status | NOT NULL, `DEFAULT 'new'` |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

---

## 16. Formularios públicos

### 16.1 `public_forms`

Formularios con enlace seguro por token (sin login): candidato a alquiler, comprador, propietario, captación, tasación.

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `type` | form_type | NOT NULL |
| `title` | text | NOT NULL |
| `secure_token` | text | NOT NULL — token del enlace. UNIQUE. Generado en app (`gen_random_uuid()` o token aleatorio); nunca reutilizar el `id` como token. |
| `property_id` | uuid | REFERENCES `properties(id)` — si el formulario es para un inmueble |
| `contact_id` | uuid | REFERENCES `contacts(id)` — destinatario, si se conoce |
| `expires_at` | timestamptz | |
| `status` | form_status | NOT NULL, `DEFAULT 'open'` |
| `created_by` | uuid | REFERENCES `profiles(id)` |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

### 16.2 `form_submissions`

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `public_form_id` | uuid | NOT NULL, REFERENCES `public_forms(id)` |
| `contact_id` | uuid | REFERENCES `contacts(id)` — contacto creado/relacionado |
| `payload` | jsonb | NOT NULL, `DEFAULT '{}'` — respuestas |
| `status` | submission_status | NOT NULL, `DEFAULT 'new'` |
| `reviewed_by` | uuid | REFERENCES `profiles(id)` |
| `reviewed_at` | timestamptz | |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

### 16.3 `form_documents`

Documentos adjuntados en un envío (RG, comprobante de ingresos…).

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `form_submission_id` | uuid | NOT NULL, REFERENCES `form_submissions(id)` ON DELETE CASCADE |
| `document_type` | text | NOT NULL |
| `file_name` | text | NOT NULL |
| `storage_path` | text | NOT NULL |
| `mime_type` | text | |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

---

## 17. Mensajería y automatización

### 17.1 `messages`

WhatsApp y email, entrantes y salientes. El contenido de WhatsApp se envía vía proveedor (API); aquí solo se registra.

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `contact_id` | uuid | REFERENCES `contacts(id)` |
| `template_id` | uuid | REFERENCES `message_templates(id)` |
| `channel` | message_channel | NOT NULL |
| `direction` | message_direction | NOT NULL |
| `status` | message_status | NOT NULL, `DEFAULT 'queued'` |
| `subject` | text | Asunto (email) |
| `body` | text | NOT NULL |
| `metadata` | jsonb | `DEFAULT '{}'` — IDs del proveedor, errores |
| `sent_at` | timestamptz | |
| `delivered_at` | timestamptz | |
| `read_at` | timestamptz | |
| `created_by` | uuid | REFERENCES `profiles(id)` |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

### 17.2 `message_templates`

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `name` | text | NOT NULL |
| `channel` | message_channel | NOT NULL |
| `subject` | text | |
| `body` | text | NOT NULL — con marcadores `{{nombre}}`, `{{inmueble}}`… |
| `is_active` | boolean | NOT NULL, `DEFAULT true` |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

UNIQUE (`company_id`, `name`, `channel`).

### 17.3 `reminders`

Recordatorios (vencimiento de alquiler, renovación, plazo judicial, seguimiento de contacto…).

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `user_id` | uuid | REFERENCES `profiles(id)` — destinatario |
| `related_entity_type` | text | |
| `related_entity_id` | uuid | |
| `title` | text | NOT NULL |
| `message` | text | |
| `remind_at` | timestamptz | NOT NULL |
| `status` | reminder_status | NOT NULL, `DEFAULT 'pending'` |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

---

## 18. Auditoría, seguridad y notificaciones

### 18.1 `audit_log`

Registro inmutable de cambios relevantes. **Sin `updated_at` modificable por trigger de negocio; solo inserción** (las políticas RLS impiden `UPDATE`/`DELETE` desde la app en Etapa 2).

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | REFERENCES `companies(id)` — nulo solo para eventos sin empresa (login fallido) |
| `actor_id` | uuid | REFERENCES `profiles(id)` |
| `action` | audit_action | NOT NULL |
| `table_name` | text | NOT NULL |
| `record_id` | uuid | |
| `old_data` | jsonb | |
| `new_data` | jsonb | |
| `ip_address` | inet | |
| `created_at` | timestamptz | NOT NULL, `DEFAULT now()` |

Sin `updated_at`: el registro de auditoría no se actualiza.

### 18.2 `backups`

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | REFERENCES `companies(id)` — nulo para respaldo global de plataforma |
| `type` | backup_type | NOT NULL |
| `status` | backup_status | NOT NULL, `DEFAULT 'scheduled'` |
| `storage_path` | text | Ubicación del respaldo |
| `size_bytes` | bigint | |
| `started_at` | timestamptz | |
| `finished_at` | timestamptz | |
| `error_message` | text | |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

> Los respaldos los ejecuta la plataforma (Supabase / job programado), no el usuario final. Esta tabla es el registro y el estado, no el mecanismo.

### 18.3 `notifications`

Notificaciones dentro de la app.

| Columna | Tipo | Restricción |
|---|---|---|
| `id` | uuid | PK |
| `company_id` | uuid | NOT NULL, REFERENCES `companies(id)` |
| `user_id` | uuid | NOT NULL, REFERENCES `profiles(id)` |
| `type` | notification_type | NOT NULL |
| `title` | text | NOT NULL |
| `message` | text | |
| `payload` | jsonb | `DEFAULT '{}'` |
| `related_entity_type` | text | |
| `related_entity_id` | uuid | |
| `status` | notification_status | NOT NULL, `DEFAULT 'unread'` |
| `read_at` | timestamptz | |
| `created_at`, `updated_at` | timestamptz | NOT NULL |

---

## 19. Resumen: inventario de tablas (55)

| Módulo | Tablas |
|---|---|
| Tenencia | `companies`, `profiles`, `roles`, `user_roles` (4) |
| CRM | `contacts`, `contact_profiles`, `contact_documents`, `contact_interactions`, `contact_tasks` (5) |
| Inmuebles | `properties`, `property_media`, `property_history`, `captures` (4) |
| Contratos | `contract_templates`, `contracts`, `contract_versions` (3) |
| Visitas | `visits` (1) |
| Alquileres | `rental_contracts`, `rent_charges`, `rent_payments`, `rent_receipts`, `owner_settlements` (5) |
| Inspecciones | `inspections`, `inspection_items` (2) |
| Reparaciones | `repair_projects`, `repair_items`, `repair_quotes`, `repair_payments`, `reimbursement_agreements` (5) |
| Corretores | `brokers`, `commissions`, `commission_rules` (3) |
| Tasaciones | `valuations`, `comparables`, `valuation_items` (3) |
| Judicial | `judicial_cases`, `case_questions`, `case_proceedings`, `case_diligences` (4) |
| Finanzas | `accounts`, `financial_transactions`, `financial_categories`, `monthly_results` (4) |
| Portal | `listings`, `listing_stats`, `listing_inquiries` (3) |
| Formularios | `public_forms`, `form_submissions`, `form_documents` (3) |
| Mensajería | `messages`, `message_templates`, `reminders` (3) |
| Auditoría | `audit_log`, `backups`, `notifications` (3) |
| **Total** | **55 tablas** |

El SQL de Etapa 1 (`001_schema_inicial.sql`) crea 10 de ellas: `companies`, `profiles`, `roles`, `user_roles`, `contacts`, `contact_profiles`, `properties`, `property_media`, `captures`, `audit_log`. Las 45 restantes se crean en migraciones posteriores con estos mismos nombres.

---

## 20. Diagrama ER (núcleo + relaciones principales)

```mermaid
erDiagram
    companies ||--o{ profiles : tiene
    companies ||--o{ roles : define
    companies ||--o{ contacts : tiene
    companies ||--o{ properties : tiene
    companies ||--o{ audit_log : registra
    profiles ||--o{ user_roles : tiene
    roles ||--o{ user_roles : asignado_en
    profiles ||--o{ brokers : es
    brokers ||--o{ captures : capta
    brokers ||--o{ visits : acompana
    brokers ||--o{ commissions : recibe
    brokers ||--o{ valuations : tasa
    brokers ||--o{ judicial_cases : perito_en
    contacts ||--o{ contact_profiles : tiene
    contacts ||--o{ contact_documents : tiene
    contacts ||--o{ contact_interactions : tiene
    contacts ||--o{ contact_tasks : tiene
    contacts ||--o{ properties : posee
    contacts ||--o{ rental_contracts : "propietario/inquilino"
    contacts ||--o{ judicial_cases : parte_en
    contacts ||--o{ form_submissions : envia
    properties ||--o{ property_media : tiene
    properties ||--o{ property_history : registra
    properties ||--o{ captures : tiene
    properties ||--o{ visits : recibe
    properties ||--o{ contracts : objeto_de
    properties ||--o{ rental_contracts : alquilado_en
    properties ||--o{ inspections : inspeccionado_en
    properties ||--o{ repair_projects : reparado_en
    properties ||--o{ valuations : tasado_en
    properties ||--o{ listings : publicado_como
    contract_templates ||--o{ contracts : origina
    contracts ||--o{ contract_versions : versiona
    contracts ||--o{ rental_contracts : respalda
    visits ||--o{ contacts : cliente
    rental_contracts ||--o{ rent_charges : genera
    rent_charges ||--o{ rent_payments : cobra
    rent_payments ||--o{ rent_receipts : emite
    rental_contracts ||--o{ owner_settlements : liquida
    rental_contracts ||--o{ inspections : tiene
    inspections ||--o{ inspection_items : detalla
    repair_projects ||--o{ repair_items : contiene
    repair_projects ||--o{ repair_quotes : presupuesta
    repair_projects ||--o{ repair_payments : paga
    repair_projects ||--o{ reimbursement_agreements : reembolsa
    commission_rules ||--o{ commissions : aplica
    valuations ||--o{ comparables : usa
    valuations ||--o{ valuation_items : calcula
    comparables ||--o{ valuation_items : ajusta
    judicial_cases ||--o{ case_questions : tiene
    judicial_cases ||--o{ case_proceedings : registra
    judicial_cases ||--o{ case_diligences : requiere
    accounts ||--o{ financial_transactions : registra
    financial_categories ||--o{ financial_transactions : clasifica
    financial_transactions ||--o{ owner_settlements : liquida
    financial_transactions ||--o{ commissions : paga
    listings ||--o{ listing_stats : mide
    listings ||--o{ listing_inquiries : recibe
    public_forms ||--o{ form_submissions : recibe
    form_submissions ||--o{ form_documents : adjunta
    message_templates ||--o{ messages : origina
    profiles ||--o{ messages : envia
    profiles ||--o{ reminders : recibe
    profiles ||--o{ notifications : recibe
    profiles ||--o{ audit_log : actor_en
```

---

## 21. Índices recomendados (para las migraciones)

- Todas las tablas de negocio: `CREATE INDEX ... ON <tabla> (company_id)`.
- Todas las FK: índice en la columna FK (`property_id`, `contact_id`, `rental_contract_id`, etc.).
- Búsquedas habituales:
  - `contacts`: `(company_id, status)`, `(company_id, full_name)` (trgm en Etapa 2 si hace falta búsqueda difusa), `(company_id, cpf)`, `(company_id, email)`.
  - `properties`: `(company_id, status)`, `(company_id, address_neighborhood)`, `(company_id, type)`, `(company_id, purpose)`, GIN en `features`.
  - `rent_charges`: `(company_id, due_date)`, `(rental_contract_id, reference_month)`.
  - `financial_transactions`: `(company_id, due_date)`, `(company_id, status)`, `(company_id, category_id)`.
  - `comparables`: `(company_id, address_neighborhood)`, `(company_id, type)`, `(company_id, value)`, `(company_id, reference_date)`.
  - `listings`: `(company_id, status)`, `(company_id, is_featured, priority)`.
  - `visits`: `(company_id, scheduled_at)`, `(broker_id, scheduled_at)`.
  - `audit_log`: `(company_id, created_at)`, `(table_name, record_id)`.

---

## 22. Decisiones abiertas / preguntas para la Etapa 2

1. **Permisos granulares:** ¿catálogo fijo de permisos por rol (`role_permissions`) o permisos derivados del rol en código? Decidir antes de la migración 002.
2. **Multi-empresa por usuario:** hoy un usuario pertenece a una empresa. Si un corretor trabaja para dos inmobiliarias, hará falta `profile_companies`.
3. **Valores por defecto de comisiones:** el modelo no fija % de comisión de captación ni de administración. La empresa debe definirlos en `commission_rules` / `companies.settings` antes de operar.
4. **Índice de reajuste de alquiler:** se guarda como texto libre (`adjustment_index`). Confirmar si se fija un catálogo (IPCA, IGPM, IPCA-E) o se deja libre.
5. **Firma electrónica:** `contracts` guarda rutas de PDF firmado, pero no define proveedor de firma (¿firma simple interna, DocuSign, Clicksign, GOV.BR?). Decidir antes del módulo de contratos.
6. **Proveedor de WhatsApp:** `messages` registra, no envía. Falta elegir proveedor (WhatsApp Business API / Twilio / Z-API, etc.) y su tabla de credenciales — que **no** va en este esquema.
7. **Búsqueda difusa** de contactos/inmuebles: evaluar `pg_trgm` en Etapa 2.
8. **Enquetes/valores de `contact.role`:** la lista de papeles es cerrada en el enum; si aparecen nuevos papeles, habrá que ampliar el enum con migración.
