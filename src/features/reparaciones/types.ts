/**
 * Tipos de reparaciones, inversiones y reembolsos (Etapa 9).
 *
 * Coinciden con las tablas de la migración 009 y con el modelo de datos
 * §10, más las extensiones documentadas en el encabezado de la
 * migración (kind, approved_by/approved_at/approved_value,
 * receipt_storage_path, recipient_id).
 *
 * El valor de la inversión NUNCA se confunde con el valor del alquiler:
 * la inversión vive en repair_projects/repair_payments y el alquiler en
 * rental_contracts.monthly_value; son tablas y columnas distintas.
 */

import type { PaymentMethod } from '@/features/alquileres/types';

/** Clasificación del proyecto (extensión documentada de la 009). */
export type RepairKind = 'repair' | 'investment';

/** Estados del modelo §2 (repair_status). */
export type RepairStatus = 'planned' | 'quoted' | 'approved' | 'in_progress' | 'done' | 'cancelled';

/**
 * Estado de exhibición. "Reembolsada" es DERIVADO, no un valor de la
 * base: proyecto done + acuerdo de reembolso fully_reimbursed.
 */
export type RepairDisplayStatus = RepairStatus | 'reimbursed';

export type RepairItemStatus = 'pending' | 'done' | 'cancelled';

export type QuoteStatus = 'pending' | 'approved' | 'rejected' | 'expired';

export type ReimbursementStatus = 'active' | 'fully_reimbursed' | 'written_off' | 'cancelled';

export const REPAIR_KIND_LABELS: Record<RepairKind, string> = {
  repair: 'Reparación',
  investment: 'Inversión / mejora',
};

export const REPAIR_STATUS_LABELS: Record<RepairDisplayStatus, string> = {
  planned: 'Pendiente',
  quoted: 'Presupuestada',
  approved: 'Aprobada',
  in_progress: 'En ejecución',
  done: 'Concluida',
  reimbursed: 'Reembolsada',
  cancelled: 'Cancelada',
};

export const REPAIR_ITEM_STATUS_LABELS: Record<RepairItemStatus, string> = {
  pending: 'Pendiente',
  done: 'Concluido',
  cancelled: 'Cancelado',
};

export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  pending: 'Pendiente',
  approved: 'Aprobado',
  rejected: 'Rechazado',
  expired: 'Vencido',
};

export const REIMBURSEMENT_STATUS_LABELS: Record<ReimbursementStatus, string> = {
  active: 'Activo',
  fully_reimbursed: 'Reembolsado por completo',
  written_off: 'Dado de baja',
  cancelled: 'Cancelado',
};

export interface RepairProject {
  id: string;
  company_id: string;
  property_id: string;
  owner_id: string | null;
  rental_contract_id: string | null;
  title: string;
  description: string | null;
  kind: RepairKind;
  status: RepairStatus;
  estimated_value: number | null;
  actual_value: number | null;
  start_date: string | null;
  end_date: string | null;
  /** Quién aprobó el gasto (extensión documentada de la 009). */
  approved_by: string | null;
  approved_at: string | null;
  approved_value: number | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Proyecto con inmueble, propietario y alquiler resueltos. */
export interface RepairProjectWithRelations extends RepairProject {
  property_code: string;
  property_title: string;
  property_address: string;
  owner_name: string | null;
  rental_label: string | null;
}

export interface RepairItem {
  id: string;
  company_id: string;
  repair_project_id: string;
  description: string;
  quantity: number;
  unit_value: number | null;
  total_value: number | null;
  status: RepairItemStatus;
  supplier_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface RepairQuote {
  id: string;
  company_id: string;
  repair_project_id: string;
  supplier_id: string | null;
  value: number;
  valid_until: string | null;
  document_storage_path: string | null;
  status: QuoteStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface RepairPayment {
  id: string;
  company_id: string;
  repair_project_id: string;
  paid_at: string;
  value: number;
  payment_method: PaymentMethod | null;
  paid_by: string | null;
  receipt_storage_path: string | null;
  financial_transaction_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReimbursementAgreement {
  id: string;
  company_id: string;
  repair_project_id: string;
  rental_contract_id: string | null;
  /** Contacto que recibe el reembolso (inquilino o propietario). */
  recipient_id: string | null;
  invested_value: number;
  reimbursed_value: number;
  balance_value: number;
  expected_recovery_date: string | null;
  status: ReimbursementStatus;
  terms: string | null;
  created_at: string;
  updated_at: string;
}

/** Acuerdo de reembolso con el nombre del destinatario resuelto. */
export interface ReimbursementAgreementWithRelations extends ReimbursementAgreement {
  recipient_name: string | null;
}

/**
 * Totales de un proyecto, calculados desde los registros reales
 * (ver services/totals.ts). Ninguno es un valor guardado a mano.
 */
export interface RepairTotals {
  /** Inversión inicial prevista (estimated_value, o suma de ítems si no hay estimado). */
  initialInvestment: number;
  /** Lo pagado por encima de la inversión inicial (0 si no hay sobrecosto). */
  additionalExpenses: number;
  /** Total invertido = inversión inicial + gastos adicionales. */
  totalInvested: number;
  /** Suma de los pagos registrados. */
  totalPaid: number;
  /** Suma reembolsada en todos los acuerdos del proyecto. */
  reimbursedValue: number;
  /** Saldo pendiente = total invertido − reembolsado (nunca negativo). */
  pendingBalance: number;
  /** Fecha prevista de recuperación más próxima entre los acuerdos activos. */
  expectedRecoveryDate: string | null;
}

/** Opciones de los desplegables de los formularios de reparación. */
export interface RepairOptions {
  properties: Array<{ id: string; code: string; title: string; status: string }>;
  contacts: Array<{ id: string; full_name: string; phone: string | null }>;
  rentals: Array<{ id: string; property_id: string; label: string }>;
}
