# Registro de etapas — Plataforma Inmobiliaria Inteligente

**Proyecto:** Plataforma Inmobiliaria Inteligente (Corretora Mariel Lopez — nombre por confirmar).
**Stack:** React + TypeScript (Vite) + Supabase (PostgreSQL + Auth + Storage).
**Idioma de la interfaz:** español. Documentos legales en portugués cuando la ley brasileña lo requiera.
**Autorización:** Victor dio autorización general el 2026-12-08 para ejecutar las etapas 2–15 una tras otra, con verificaciones de puerta de etapa, sin pedir autorización por etapa.

## Estado general

| Etapa | Estado | Resultado |
|---|---|---|
| 1. Arquitectura y base de datos | ✅ Completada | Arquitectura, modelo de datos (55 tablas), plan de ejecución, migración 001 (10 tablas, RLS), scaffold README. |
| 2. Autenticación, usuarios, empresas y seguridad | ⏳ En curso | |
| 3. CRM y gestión de clientes | ⬜ Pendiente | |
| 4. Inmuebles y captaciones | ⬜ Pendiente | |
| 5. Corredores y visitas | ⬜ Pendiente | |
| 6. Contratos y documentos automáticos | ⬜ Pendiente | |
| 7. Alquileres, cobros, recibos y liquidaciones | ⬜ Pendiente | |
| 8. Vistorias de entrada y salida | ⬜ Pendiente | |
| 9. Reparaciones, inversiones y reembolsos | ⬜ Pendiente | |
| 10. Evaluaciones inmobiliarias y PTAM | ⬜ Pendiente | |
| 11. Pericias judiciales | ⬜ Pendiente | |
| 12. Finanzas y administración | ⬜ Pendiente | |
| 13. Portal público | ⬜ Pendiente | |
| 14. Inteligencia artificial y WhatsApp | ⬜ Pendiente | |
| 15. Seguridad avanzada, auditoría, backups y pruebas finales | ⬜ Pendiente | |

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
