import type { ReactNode } from 'react';
import { Alert } from '@/components/ui';
import { formatBRL } from '@/lib/utils';
import type { MonthlyAggregate } from '../services/calc';

/** Converte o texto de um input numérico em número ou null (vazio). */
export function parseNumberInput(value: string): number | null {
  const trimmed = value.trim().replace(/\./g, '').replace(',', '.');
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isNaN(parsed) ? null : parsed;
}

/** Número para preencher um input (vazio quando null). */
export function numberToInput(value: number | null | undefined): string {
  return value == null ? '' : String(value).replace('.', ',');
}

export function PageShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-500">{subtitle}</p>
        </div>
        {actions}
      </div>
      {children}
    </div>
  );
}

export function NoCompanyAlert() {
  return (
    <Alert variant="warning">
      Você ainda não tem empresa. Crie uma empresa para usar este módulo.
    </Alert>
  );
}

const MONTH_LABELS = [
  'jan', 'fev', 'mar', 'abr', 'mai', 'jun',
  'jul', 'ago', 'set', 'out', 'nov', 'dez',
];

/**
 * Gráfico de barras simples com divs/CSS: um valor por mês.
 * `secondary` desenha uma segunda barra (ex.: recebido vs gerado).
 */
export function MonthlyBarChart({
  data,
  primary,
  secondary,
  primaryLabel,
  secondaryLabel,
}: {
  data: MonthlyAggregate[];
  primary: (month: MonthlyAggregate) => number;
  secondary?: (month: MonthlyAggregate) => number;
  primaryLabel: string;
  secondaryLabel?: string;
}) {
  const max = Math.max(
    1,
    ...data.map((month) => Math.max(primary(month), secondary?.(month) ?? 0)),
  );
  return (
    <div>
      <div className="flex items-end gap-1 sm:gap-2" role="img" aria-label={primaryLabel}>
        {data.map((month) => (
          <div key={month.month} className="flex flex-1 flex-col items-center gap-1">
            <div className="flex h-32 w-full items-end justify-center gap-0.5">
              <div
                className="w-2.5 rounded-t bg-emerald-600 sm:w-4"
                style={{ height: `${Math.max(2, (primary(month) / max) * 100)}%` }}
                title={`${MONTH_LABELS[month.month - 1]} — ${primaryLabel}: ${formatBRL(primary(month))}`}
              />
              {secondary && (
                <div
                  className="w-2.5 rounded-t bg-sky-500 sm:w-4"
                  style={{ height: `${Math.max(2, (secondary(month) / max) * 100)}%` }}
                  title={`${MONTH_LABELS[month.month - 1]} — ${secondaryLabel ?? ''}: ${formatBRL(secondary(month))}`}
                />
              )}
            </div>
            <span className="text-[10px] text-slate-500 sm:text-xs">
              {MONTH_LABELS[month.month - 1]}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" /> {primaryLabel}
        </span>
        {secondary && secondaryLabel && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" /> {secondaryLabel}
          </span>
        )}
      </div>
    </div>
  );
}
