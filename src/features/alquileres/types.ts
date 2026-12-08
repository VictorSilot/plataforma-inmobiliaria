/**
 * Tipos de alquileres, cobros, recibos, liquidaciones y comisiones
 * (Etapa 7).
 *
 * Coinciden con las tablas de la migración 007 y con el modelo de datos
 * §8 y §11.2–§11.3. No hay ningún porcentaje ni regla financiera con
 * valor por defecto en el modelo: la comisión de administración, la
 * multa y el interés son NULL si la empresa no los definió para el
 * contrato, y las reglas de comisión las define la empresa por regla.
 */

export type RentalContractStatus =
  | 'draft'
  | 'active'
  | 'expired'
  | 'terminated'
  | 'cancelled'
  | 'under_renewal';

export type GuaranteeType = 'deposit' | 'guarantor' | 'insurance' | 'bank_guarantee' | 'none';

export type RentChargeStatus =
  | 'pending'
  | 'paid'
  | 'partially_paid'
  | 'overdue'
  | 'cancelled'
  | 'in_collection';

export type PaymentMethod = 'pix' | 'bank_transfer' | 'boleto' | 'cash' | 'card' | 'other';

export type RentReceiptStatus = 'issued' | 'cancelled';

export type SettlementStatus = 'pending' | 'paid' | 'partially_paid' | 'cancelled';

export type CommissionRuleType = 'sale' | 'rent' | 'capture' | 'administration' | 'referral';

export type CommissionStatus = 'pending' | 'approved' | 'paid' | 'cancelled';

export const RENTAL_CONTRACT_STATUS_LABELS: Record<RentalContractStatus, string> = {
  draft: 'Borrador',
  active: 'Activo',
  expired: 'Vencido',
  terminated: 'Rescindido',
  cancelled: 'Cancelado',
  under_renewal: 'En renovación',
};

export const GUARANTEE_TYPE_LABELS: Record<GuaranteeType, string> = {
  deposit: 'Depósito',
  guarantor: 'Fiador',
  insurance: 'Seguro fianza',
  bank_guarantee: 'Garantía bancaria',
  none: 'Sin garantía',
};

export const RENT_CHARGE_STATUS_LABELS: Record<RentChargeStatus, string> = {
  pending: 'Pendiente',
  paid: 'Pagado',
  partially_paid: 'Pagado parcialmente',
  overdue: 'Vencido',
  cancelled: 'Cancelado',
  in_collection: 'En cobranza',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  pix: 'PIX',
  bank_transfer: 'Transferencia bancaria',
  boleto: 'Boleto',
  cash: 'Efectivo',
  card: 'Tarjeta',
  other: 'Otro',
};

export const SETTLEMENT_STATUS_LABELS: Record<SettlementStatus, string> = {
  pending: 'Pendiente',
  paid: 'Pagado',
  partially_paid: 'Pagado parcialmente',
  cancelled: 'Cancelado',
};

export const COMMISSION_RULE_TYPE_LABELS: Record<CommissionRuleType, string> = {
  sale: 'Venta',
  rent: 'Alquiler',
  capture: 'Captación',
  administration: 'Administración',
  referral: 'Referencia',
};

export const COMMISSION_STATUS_LABELS: Record<CommissionStatus, string> = {
  pending: 'Pendiente',
  approved: 'Aprobada',
  paid: 'Pagada',
  cancelled: 'Cancelada',
};

/**
 * Estado de exhibición de un cargo en el calendario de vencimientos.
 * Se calcula en la aplicación a partir del estado del cargo, la fecha
 * de vencimiento y lo pagado (ver services/money.ts).
 */
export type ChargeDisplayStatus = 'paid' | 'due_soon' | 'overdue' | 'partial' | 'cancelled';

export const CHARGE_DISPLAY_STATUS_LABELS: Record<ChargeDisplayStatus, string> = {
  paid: 'Pagado',
  due_soon: 'Vence pronto',
  overdue: 'Vencido',
  partial: 'Parcial',
  cancelled: 'Cancelado',
};

export type ChargeDisplayVariant = 'success' | 'info' | 'warning' | 'danger' | 'default';

export const CHARGE_DISPLAY_STATUS_VARIANTS: Record<ChargeDisplayStatus, ChargeDisplayVariant> = {
  paid: 'success',
  due_soon: 'info',
  overdue: 'danger',
  partial: 'warning',
  cancelled: 'default',
};

export interface RentalContract {
  id: string;
  company_id: string;
  property_id: string;
  owner_id: string;
  tenant_id: string;
  broker_id: string | null;
  contract_id: string | null;
  start_date: string;
  end_date: string;
  monthly_value: number;
  due_day: number;
  guarantee_type: GuaranteeType;
  guarantee_details: string | null;
  /** % de comisión de administración. NULL = la empresa no definió ninguna. */
  admin_commission_percent: number | null;
  adjustment_index: string | null;
  adjustment_period_months: number | null;
  /** Multa por atraso (%). NULL = sin regla de mora configurada. */
  fine_percent: number | null;
  /** Interés moratorio mensual (%). NULL = sin regla de mora configurada. */
  interest_percent_monthly: number | null;
  status: RentalContractStatus;
  created_at: string;
  updated_at: string;
}

/** Contrato de alquiler con propietario, inquilino, inmueble y corredor resueltos. */
export interface RentalContractWithRelations extends RentalContract {
  property_code: string;
  property_title: string;
  property_address: string;
  owner_name: string;
  tenant_name: string;
  broker_name: string | null;
}

export interface RentCharge {
  id: string;
  company_id: string;
  rental_contract_id: string;
  reference_month: string;
  due_date: string;
  expected_value: number;
  paid_value: number;
  fine_value: number;
  interest_value: number;
  correction_value: number;
  discount_value: number;
  status: RentChargeStatus;
  days_late: number;
  created_at: string;
  updated_at: string;
}

export interface RentPayment {
  id: string;
  company_id: string;
  rent_charge_id: string;
  rental_contract_id: string;
  paid_at: string;
  value: number;
  payment_method: PaymentMethod | null;
  reference: string | null;
  received_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface RentReceipt {
  id: string;
  company_id: string;
  rent_payment_id: string;
  receipt_number: string;
  issued_at: string;
  pdf_storage_path: string | null;
  status: RentReceiptStatus;
  created_at: string;
  updated_at: string;
}

export interface OwnerSettlement {
  id: string;
  company_id: string;
  rental_contract_id: string;
  owner_id: string;
  reference_month: string;
  tenant_paid_value: number;
  commission_value: number;
  expenses_value: number;
  net_value: number;
  transfer_date: string | null;
  status: SettlementStatus;
  financial_transaction_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface CommissionRule {
  id: string;
  company_id: string;
  name: string;
  type: CommissionRuleType;
  /** Porcentaje definido por la empresa al crear la regla (sin valor por defecto). */
  percent: number;
  min_value: number | null;
  max_value: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Commission {
  id: string;
  company_id: string;
  broker_id: string;
  commission_rule_id: string | null;
  source_type: string;
  source_id: string;
  base_value: number;
  percent: number;
  value: number;
  status: CommissionStatus;
  paid_at: string | null;
  financial_transaction_id: string | null;
  created_at: string;
  updated_at: string;
}

/** Comisión con el nombre del corredor y de la regla resueltos. */
export interface CommissionWithRelations extends Commission {
  broker_name: string;
  rule_name: string | null;
}

/** Liquidación con el nombre del propietario resuelto. */
export interface OwnerSettlementWithRelations extends OwnerSettlement {
  owner_name: string;
  property_title: string;
}

/** Opciones de los desplegables del formulario de alquiler. */
export interface RentalOptions {
  properties: Array<{ id: string; code: string; title: string; status: string; rent_price: number | null }>;
  contacts: Array<{ id: string; full_name: string; phone: string | null }>;
  brokers: Array<{ id: string; full_name: string; creci: string; creci_state: string }>;
}
