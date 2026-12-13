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
 * Regras de comissão (Etapa 7).
 *
 * Configuráveis por empresa, SEM valores padrão: a porcentagem é
 * definida explicitamente ao criar cada regra. O seed traz apenas UMA
 * regra de EXEMPLO DE TESTE.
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
    onError: (error) => setSubmitError(error instanceof Error ? error.message : 'Não foi possível criar a regra.'),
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
          <h1 className="text-2xl font-bold text-slate-900">Regras de comissão</h1>
          <p className="text-slate-600">
            {company?.trade_name ?? company?.legal_name ?? ''} · As comissões são calculadas apenas
            com as regras que a empresa define aqui. Não há porcentagens padrão.
          </p>
        </div>

        {rulesQuery.isError && (
          <Alert variant="error">Não foi possível carregar as regras de comissão.</Alert>
        )}

        <Card>
          <CardHeader title="Nova regra" subtitle="A porcentagem é obrigatória e é definida pela empresa." />
          <CardBody>
            <CommissionRuleForm
              onSubmit={(values) => createMutation.mutate(values)}
              submitting={createMutation.isPending}
              error={submitError}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Regras configuradas" subtitle="Uma regra inativa não pode ser usada para novas comissões." />
          <CardBody>
            <Table
              headers={['Nome', 'Tipo', 'Porcentagem', 'Piso', 'Teto', 'Estado', '']}
              emptyMessage={rulesQuery.isLoading ? 'Carregando…' : 'Ainda não há regras de comissão.'}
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
                      {rule.is_active ? 'Ativa' : 'Inativa'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={toggleMutation.isPending}
                      onClick={() => toggleMutation.mutate({ id: rule.id, active: !rule.is_active })}
                    >
                      {rule.is_active ? 'Desativar' : 'Ativar'}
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
