import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Table, TableCell, TableRow } from '@/components/ui';
import { formatBRL } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import { CommissionRuleForm } from '../components/CommissionRuleForm';
import { createCommissionRule, listCommissionRules, setCommissionRuleActive } from '../services/settlements';
import { COMMISSION_RULE_TYPE_LABELS } from '../types';
import type { CommissionRuleFormValues } from '../validation';

/**
 * Reglas de comisión (Etapa 7).
 *
 * Configurables por empresa, SIN valores por defecto: el porcentaje se
 * define explícitamente al crear cada regla. El seed solo trae UNA
 * regla de EJEMPLO DE PRUEBA.
 */
export function CommissionRulesPage() {
  const { company, companyId } = useCurrentCompany();
  const queryClient = useQueryClient();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const rulesQuery = useQuery({
    queryKey: ['company', companyId, 'commission-rules'],
    queryFn: () => listCommissionRules(companyId as string),
    enabled: Boolean(companyId),
  });
  const rules = rulesQuery.data ?? [];

  const createMutation = useMutation({
    mutationFn: (values: CommissionRuleFormValues) => createCommissionRule(companyId as string, values),
    onSuccess: () => {
      setSubmitError(null);
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'commission-rules'] });
    },
    onError: (error) => setSubmitError(error instanceof Error ? error.message : 'No se pudo crear la regla.'),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => setCommissionRuleActive(id, active),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'commission-rules'] });
    },
  });

  return (
    <RequireRole roles={['admin', 'financial']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reglas de comisión</h1>
          <p className="text-slate-600">
            {company?.trade_name ?? company?.legal_name ?? ''} · Las comisiones se calculan solo
            con las reglas que la empresa define aquí. No hay porcentajes por defecto.
          </p>
        </div>

        {rulesQuery.isError && (
          <Alert variant="error">No se pudieron cargar las reglas de comisión.</Alert>
        )}

        <Card>
          <CardHeader title="Nueva regla" subtitle="El porcentaje es obligatorio y lo define la empresa." />
          <CardBody>
            <CommissionRuleForm
              onSubmit={(values) => createMutation.mutate(values)}
              submitting={createMutation.isPending}
              error={submitError}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Reglas configuradas" subtitle="Una regla inactiva no se puede usar para nuevas comisiones." />
          <CardBody>
            <Table
              headers={['Nombre', 'Tipo', 'Porcentaje', 'Piso', 'Techo', 'Estado', '']}
              emptyMessage={rulesQuery.isLoading ? 'Cargando…' : 'Todavía no hay reglas de comisión.'}
            >
              {rules.map((rule) => (
                <TableRow key={rule.id}>
                  <TableCell>{rule.name}</TableCell>
                  <TableCell>{COMMISSION_RULE_TYPE_LABELS[rule.type]}</TableCell>
                  <TableCell>{rule.percent} %</TableCell>
                  <TableCell>{rule.min_value !== null ? formatBRL(rule.min_value) : '—'}</TableCell>
                  <TableCell>{rule.max_value !== null ? formatBRL(rule.max_value) : '—'}</TableCell>
                  <TableCell>
                    <Badge variant={rule.is_active ? 'success' : 'default'}>
                      {rule.is_active ? 'Activa' : 'Inactiva'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={toggleMutation.isPending}
                      onClick={() => toggleMutation.mutate({ id: rule.id, active: !rule.is_active })}
                    >
                      {rule.is_active ? 'Desactivar' : 'Activar'}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
