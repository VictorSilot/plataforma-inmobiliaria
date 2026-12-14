import { useMemo, useState } from 'react';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  Input,
  Table,
  TableCell,
  TableRow,
} from '@/components/ui';
import { errorMessage, formatBRL, formatDateTime } from '@/lib/utils';
import {
  useContactOptions,
  useDimobData,
  useDimobMutations,
  useOperations,
  usePropertyOptions,
} from '../hooks';
import {
  buildDimobTestFile,
  consolidateDimob,
  round2,
  validateDimobDrafts,
  type DimobContactInfo,
} from '../services/calc';
import { DIMOB_RECORD_TYPE_LABELS } from '../types';
import { NoCompanyAlert, PageShell } from '../components/shared';

const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

function downloadTextFile(fileName: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Painel DIMOB: consolida locações e intermediações do ano a partir dos
 * contratos de locação e das operações de venda, valida CPF/CNPJ das
 * partes e gera um arquivo de texto de TESTE para conferência.
 *
 * Este sistema NÃO transmite a DIMOB. A declaração oficial é feita no
 * programa DIMOB da Receita Federal; aqui só se registra manualmente,
 * depois, que a transmissão foi feita e a nota do recibo.
 */
export function DimobPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const [year, setYear] = useState(new Date().getFullYear() - 1);
  const { records, rentalContracts } = useDimobData(companyId, year);
  const operations = useOperations(companyId);
  const contacts = useContactOptions(companyId);
  const properties = usePropertyOptions(companyId);
  const mutations = useDimobMutations(companyId);

  const [receiptNote, setReceiptNote] = useState('');
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const contactsById = useMemo(() => {
    const map = new Map<string, DimobContactInfo>();
    for (const contact of contacts.data ?? []) {
      map.set(contact.id, {
        full_name: contact.full_name,
        cpf: contact.cpf,
        cnpj: contact.cnpj,
      });
    }
    return map;
  }, [contacts.data]);

  const propertyLabel = useMemo(
    () =>
      new Map(
        (properties.data ?? []).map((p) => [p.id, `${p.commercial_code ?? p.code} — ${p.title}`]),
      ),
    [properties.data],
  );

  const drafts = useMemo(
    () =>
      consolidateDimob(
        year,
        rentalContracts.data ?? [],
        (operations.data ?? []).map((op) => ({
          id: op.id,
          operation_type: op.operation_type,
          property_id: op.property_id,
          buyer_id: op.buyer_id,
          seller_id: op.seller_id,
          commission_total: op.commission_total,
          commission_status: op.commission_status,
          closed_at: op.closed_at,
        })),
      ),
    [year, rentalContracts.data, operations.data],
  );

  const validations = useMemo(
    () => validateDimobDrafts(drafts, contactsById),
    [drafts, contactsById],
  );
  const issuesByIndex = useMemo(() => {
    const map = new Map<number, string[]>();
    for (const validation of validations) map.set(validation.index, validation.issues);
    return map;
  }, [validations]);

  const saved = records.data ?? [];
  const transmitted = saved.filter((record) => record.transmitted_at);
  const totals = {
    rent: round2(drafts.reduce((s, d) => s + (d.rent_value ?? 0), 0)),
    commission: round2(drafts.reduce((s, d) => s + (d.commission_value ?? 0), 0)),
    locacoes: drafts.filter((d) => d.record_type === 'locacao').length,
    intermediacoes: drafts.filter((d) => d.record_type === 'intermediacao').length,
  };

  if (companyLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!company || !companyId) return <NoCompanyAlert />;

  const nameOf = (id: string | null) =>
    id ? (contactsById.get(id)?.full_name ?? 'Contato') : '—';

  const saveConsolidation = async () => {
    setActionMessage(null);
    setActionError(null);
    const notes = new Map<number, string>();
    for (const validation of validations) {
      notes.set(validation.index, validation.issues.join(' '));
    }
    try {
      const count = await mutations.saveDrafts.mutateAsync({
        year,
        drafts,
        validationNotesByIndex: notes,
      });
      setActionMessage(
        `Consolidação de ${year} salva com ${count} registro(s). Registros já marcados como transmitidos foram preservados.`,
      );
    } catch (error) {
      setActionError(errorMessage(error));
    }
  };

  const downloadTestFile = () => {
    const content = buildDimobTestFile(year, drafts, contactsById);
    downloadTextFile(`dimob-teste-${year}.txt`, content);
  };

  const markTransmitted = async () => {
    setActionMessage(null);
    setActionError(null);
    try {
      await mutations.markTransmitted.mutateAsync({ year, receiptNote: receiptNote.trim() });
      setReceiptNote('');
      setActionMessage(
        `Transmissão de ${year} registrada manualmente. Guarde o recibo oficial da Receita junto aos documentos da empresa.`,
      );
    } catch (error) {
      setActionError(errorMessage(error));
    }
  };

  const loading =
    records.isLoading || rentalContracts.isLoading || operations.isLoading || contacts.isLoading;

  return (
    <PageShell
      title="DIMOB"
      subtitle="Consolidação anual das locações administradas e das intermediações de venda para preparar a declaração. A transmissão oficial é feita no programa DIMOB da Receita Federal — este painel não transmite nada."
      actions={
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setYear((y) => y - 1)}>
            ← {year - 1}
          </Button>
          <span className="text-lg font-bold text-slate-900">{year}</span>
          <Button variant="secondary" size="sm" onClick={() => setYear((y) => y + 1)}>
            {year + 1} →
          </Button>
        </div>
      }
    >
      <Alert variant="info" title="Como funciona">
        1) Confira a consolidação abaixo (vem dos contratos de locação e das operações de venda
        do ano). 2) Corrija os cadastros sem CPF/CNPJ válido. 3) Salve a consolidação e baixe o
        arquivo de teste para conferência. 4) Faça a declaração no programa oficial DIMOB da
        Receita Federal. 5) Volte aqui e registre manualmente a transmissão com a nota do recibo.
      </Alert>

      {actionMessage && <Alert variant="success">{actionMessage}</Alert>}
      {actionError && <Alert variant="error">{actionError}</Alert>}
      {records.isError && <Alert variant="error">{errorMessage(records.error)}</Alert>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardBody>
            <p className="text-sm text-slate-500">Registros de locação</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{totals.locacoes}</p>
            <p className="text-sm text-slate-500">Aluguéis: {formatBRL(totals.rent)}</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-sm text-slate-500">Intermediações (vendas)</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{totals.intermediacoes}</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-sm text-slate-500">Comissões no ano</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              {formatBRL(totals.commission)}
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-sm text-slate-500">Registros com pendência</p>
            <p
              className={`mt-1 text-2xl font-bold ${validations.length > 0 ? 'text-red-700' : 'text-emerald-700'}`}
            >
              {validations.length}
            </p>
            <p className="text-sm text-slate-500">de {drafts.length} consolidados</p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title={`Consolidação de ${year}`}
          subtitle="Locação: um registro por mês vigente de cada contrato. Intermediação: vendas fechadas no ano."
          actions={
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={downloadTestFile} disabled={drafts.length === 0}>
                Baixar arquivo de teste (.txt)
              </Button>
              <Button
                onClick={() => void saveConsolidation()}
                loading={mutations.saveDrafts.isPending}
                disabled={drafts.length === 0}
              >
                Salvar consolidação
              </Button>
            </div>
          }
        />
        <CardBody className="space-y-3">
          <p className="text-xs text-slate-500">
            O arquivo baixado é um arquivo de <strong>teste/conferência interna</strong>, com
            layout próprio documentado no cabeçalho. Não é o layout oficial da Receita e não serve
            para transmissão.
          </p>
          {loading ? (
            <p className="text-sm text-slate-500">Consolidando registros…</p>
          ) : (
            <Table
              headers={['Mês', 'Tipo', 'Parte 1', 'Parte 2', 'Imóvel', 'Aluguel', 'Comissão', 'Validação']}
              emptyMessage={
                drafts.length === 0
                  ? `Nenhuma locação ou venda encontrada em ${year}. Verifique os contratos de locação e as operações fechadas.`
                  : undefined
              }
            >
              {drafts.map((draft, index) => {
                const issues = issuesByIndex.get(index) ?? [];
                return (
                  <TableRow key={index}>
                    <TableCell>{MONTH_NAMES[draft.month - 1]}</TableCell>
                    <TableCell>{DIMOB_RECORD_TYPE_LABELS[draft.record_type]}</TableCell>
                    <TableCell>
                      <span className="block">{nameOf(draft.owner_id)}</span>
                      <span className="block text-xs text-slate-500">
                        {draft.record_type === 'locacao' ? 'Locador' : 'Vendedor'}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="block">{nameOf(draft.tenant_id)}</span>
                      <span className="block text-xs text-slate-500">
                        {draft.record_type === 'locacao' ? 'Locatário' : 'Comprador'}
                      </span>
                    </TableCell>
                    <TableCell>
                      {draft.property_id
                        ? (propertyLabel.get(draft.property_id) ?? 'Imóvel')
                        : '—'}
                    </TableCell>
                    <TableCell>
                      {draft.rent_value != null ? formatBRL(draft.rent_value) : '—'}
                    </TableCell>
                    <TableCell>
                      {draft.commission_value != null ? formatBRL(draft.commission_value) : '—'}
                    </TableCell>
                    <TableCell>
                      {issues.length === 0 ? (
                        <Badge variant="success">Completo</Badge>
                      ) : (
                        <span className="block max-w-56 text-xs text-red-700">
                          {issues.join(' ')}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </Table>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Registro da transmissão (manual)"
          subtitle={`${saved.length} registro(s) salvo(s) para ${year} · ${transmitted.length} marcado(s) como transmitido(s)`}
        />
        <CardBody className="space-y-4">
          {transmitted.length > 0 && (
            <Alert variant="success">
              Transmissão registrada em {formatDateTime(transmitted[0].transmitted_at)}
              {transmitted[0].receipt_note ? ` — Recibo: ${transmitted[0].receipt_note}` : ''}.
              Este registro é manual: a prova da entrega é o recibo oficial da Receita Federal.
            </Alert>
          )}
          {saved.length === 0 ? (
            <p className="text-sm text-slate-500">
              Salve a consolidação primeiro. Depois de transmitir no programa oficial da Receita,
              registre aqui a data e a nota do recibo.
            </p>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <Field
                label="Nota do recibo oficial"
                hint="Ex.: número do recibo, data/hora da entrega no programa da Receita."
              >
                <Input
                  className="w-80 max-w-full"
                  value={receiptNote}
                  onChange={(e) => setReceiptNote(e.target.value)}
                  placeholder="Recibo nº …"
                />
              </Field>
              <Button
                onClick={() => void markTransmitted()}
                loading={mutations.markTransmitted.isPending}
                disabled={saved.length === transmitted.length}
              >
                Registrar transmissão feita na Receita
              </Button>
            </div>
          )}
        </CardBody>
      </Card>
    </PageShell>
  );
}
