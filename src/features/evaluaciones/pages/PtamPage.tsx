import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Table, TableCell, TableRow } from '@/components/ui';
import { formatBRL, formatDate, formatDateTime } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import { loadPtamData } from '../services/ptam';
import { downloadPdfBytes, generatePtamPdf } from '../services/ptamPdf';
import { CalculationMemory } from '../components/CalculationMemory';
import {
  COMPARABLE_SOURCE_LABELS,
  VALUATION_METHOD_LABELS,
  VALUATION_PROPERTY_CONDITION_LABELS,
  VALUATION_PROPERTY_TYPE_LABELS,
  VALUATION_PURPOSE_LABELS,
} from '../types';

/**
 * Pré-visualização e download do PTAM (Etapa 10).
 *
 * Mostra exatamente o mesmo que o PDF: dados do avaliador (com
 * CRECI), do imóvel, dos comparáveis com suas fontes, memória de
 * cálculo e valor concluído. Se o PTAM é um RASCUNHO, a página o
 * diz em destaque e o PDF também: nunca se apresenta como final.
 *
 * Sem valor concluído não há PTAM para gerar: o botão de download
 * não aparece e a página explica o que falta (não é um botão
 * decorativo: a ação não existe até que haja algo para baixar).
 */
export function PtamPage() {
  const { id } = useParams<{ id: string }>();
  const { companyId } = useCurrentCompany();
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const ptamQuery = useQuery({
    queryKey: ['company', companyId, 'ptam', id],
    queryFn: () => loadPtamData(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });
  const data = ptamQuery.data ?? null;

  async function onDownload() {
    if (!data) return;
    setDownloadError(null);
    setDownloading(true);
    try {
      const bytes = await generatePtamPdf(data);
      const code = data.valuation.property_code ?? 'avaliacao';
      downloadPdfBytes(bytes, `PTAM-${code}-${data.isApproved ? 'aprovado' : 'rascunho'}.pdf`);
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : 'Não foi possível gerar o PDF do PTAM.');
    } finally {
      setDownloading(false);
    }
  }

  if (ptamQuery.isLoading) {
    return <p className="text-slate-600">Carregando…</p>;
  }

  if (!data) {
    return (
      <div className="space-y-4">
        <Alert variant="error">A avaliação não existe ou não pertence a esta empresa.</Alert>
        <Link to="/evaluaciones" className="text-emerald-700 hover:underline">
          Voltar às avaliações
        </Link>
      </div>
    );
  }

  const { valuation: v } = data;
  const hasConclusion = v.conclusion_value !== null;

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'appraiser']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              PTAM — {v.property_title ?? 'Avaliação imobiliária'}
            </h1>
            <p className="text-slate-600">
              {v.property_code ?? '—'} · {VALUATION_PURPOSE_LABELS[v.purpose]} ·{' '}
              {VALUATION_METHOD_LABELS[v.method]}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={`/evaluaciones/${v.id}`}>
              <Button variant="secondary">Voltar à ficha</Button>
            </Link>
            {hasConclusion && (
              <Button onClick={() => void onDownload()} loading={downloading}>
                Baixar PTAM em PDF
              </Button>
            )}
          </div>
        </div>

        {downloadError && <Alert variant="error">{downloadError}</Alert>}

        {data.isApproved ? (
          <Alert variant="info">
            PTAM APROVADO por {v.approved_by_name ?? '—'} em {formatDateTime(v.approved_at)}.
          </Alert>
        ) : (
          <Alert variant="error">
            RASCUNHO — PENDENTE DE APROVAÇÃO. Este documento não é um PTAM final: só é final
            quando um profissional qualificado o aprova na ficha da avaliação.
          </Alert>
        )}

        {!hasConclusion && (
          <Alert variant="error">
            Ainda não há valor concluído: salve o cálculo na ficha da avaliação para poder
            gerar o PTAM.
          </Alert>
        )}

        <Card>
          <CardHeader title="Dados da avaliação" />
          <CardBody>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="font-medium text-slate-700">Solicitante</dt>
                <dd className="text-slate-900">{v.requester_name}</dd>
              </div>
              <div>
                <dt className="font-medium text-slate-700">Data de solicitação</dt>
                <dd className="text-slate-900">{formatDate(v.requested_at)}</dd>
              </div>
              <div>
                <dt className="font-medium text-slate-700">Avaliador</dt>
                <dd className="text-slate-900">
                  {v.appraiser_name ?? 'Não atribuído'}
                  {v.appraiser_creci ? ` · CRECI ${v.appraiser_creci}` : ''}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-slate-700">Dados de mercado</dt>
                <dd className="text-slate-900">
                  {v.market_data.indice_referencia ?? 'Sem índice de referência'}
                </dd>
                <dd className="text-slate-600">
                  {v.market_data.fuente_datos_mercado ?? 'Sem fonte de dados de mercado'}
                </dd>
              </div>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Imóvel avaliado" />
          <CardBody>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="font-medium text-slate-700">Imóvel</dt>
                <dd className="text-slate-900">
                  {v.property_title ?? 'Sem imóvel vinculado'} ({v.property_code ?? '—'})
                </dd>
                <dd className="text-slate-600">{v.property_address}</dd>
              </div>
              <div>
                <dt className="font-medium text-slate-700">Características</dt>
                <dd className="text-slate-900">
                  {v.property_type ? VALUATION_PROPERTY_TYPE_LABELS[v.property_type] : '—'}
                  {v.property_condition
                    ? ` · ${VALUATION_PROPERTY_CONDITION_LABELS[v.property_condition]}`
                    : ''}
                </dd>
                <dd className="text-slate-600">
                  Área total: {v.property_total_area_m2 ?? '—'} m² · Construída:{' '}
                  {v.property_built_area_m2 ?? '—'} m² · Quartos: {v.property_bedrooms ?? '—'}
                </dd>
              </div>
            </dl>
            {data.photos.length > 0 && (
              <p className="mt-3 text-sm text-slate-600">
                Fotos registradas do imóvel: {data.photos.length} (ver ficha do imóvel na
                plataforma).
              </p>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Comparáveis (com fonte)" />
          <CardBody>
            {data.rows.length === 0 ? (
              <p className="text-sm text-slate-600">
                Sem comparáveis vinculados ainda. Sem comparáveis não há cálculo nem valor estimado.
              </p>
            ) : (
              <Table headers={['Comparável', 'Fonte', 'Características', 'Valor', 'Data do dado']}>
                {data.rows.map((row) => {
                  const c = row.comparable;
                  return (
                    <TableRow key={c.id}>
                      <TableCell>
                        <span className="font-medium text-slate-900">
                          {c.address_neighborhood ?? 'Sem bairro'}
                          {c.address_city ? ` · ${c.address_city}` : ''}
                        </span>
                        {c.notes && <span className="block text-xs text-slate-500">{c.notes}</span>}
                      </TableCell>
                      <TableCell>
                        {COMPARABLE_SOURCE_LABELS[c.source]}
                        {c.source_url && (
                          <span className="block max-w-40 truncate text-xs text-slate-500" title={c.source_url}>
                            {c.source_url}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        {c.type ? VALUATION_PROPERTY_TYPE_LABELS[c.type] : '—'}
                        <span className="block text-xs text-slate-500">
                          {c.total_area_m2 !== null ? `${c.total_area_m2} m²` : ''}
                          {c.bedrooms !== null ? ` · ${c.bedrooms} quarto(s)` : ''}
                          {c.condition ? ` · ${VALUATION_PROPERTY_CONDITION_LABELS[c.condition]}` : ''}
                        </span>
                      </TableCell>
                      <TableCell>
                        {formatBRL(c.value)}
                        {c.value_per_m2 !== null && (
                          <span className="block text-xs text-slate-500">
                            {formatBRL(c.value_per_m2)}/m²
                          </span>
                        )}
                      </TableCell>
                      <TableCell>{formatDate(c.reference_date)}</TableCell>
                    </TableRow>
                  );
                })}
              </Table>
            )}
          </CardBody>
        </Card>

        <CalculationMemory
          comparables={data.rows.map((row) => row.comparable)}
          result={
            data.totalAdjusted !== null && data.averageAdjusted !== null
              ? {
                  lines: data.rows
                    .filter((row) => row.adjustedValue !== null)
                    .map((row) => ({
                      comparableId: row.comparable.id,
                      value: row.comparable.value,
                      adjustmentAmount: row.adjustmentAmount ?? 0,
                      adjustmentReason: row.item ? row.item.description : null,
                      adjustedValue: row.adjustedValue as number,
                      factor: row.item?.factor ?? 0,
                    })),
                  totalAdjusted: data.totalAdjusted,
                  estimate: data.averageAdjusted,
                  count: data.rows.filter((row) => row.adjustedValue !== null).length,
                }
              : null
          }
          note="A memória de cálculo salva. O PDF leva esta mesma memória."
        />

        <Card>
          <CardHeader title="Valor concluído" />
          <CardBody>
            <p className="text-lg">
              Valor concluído:{' '}
              <strong className="text-emerald-800">{data.conclusionFormatted}</strong>
            </p>
            {v.conclusion_notes && <p className="mt-2 text-sm text-slate-700">{v.conclusion_notes}</p>}
            <p className="mt-3">
              <Badge variant={data.isApproved ? 'success' : 'warning'}>
                {data.isApproved ? 'PTAM aprovado' : 'PTAM em rascunho'}
              </Badge>
            </p>
            {data.isApproved && (
              <p className="mt-2 text-sm text-slate-600">
                Aprovado por {v.approved_by_name ?? '—'} em {formatDateTime(v.approved_at)}.
              </p>
            )}
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
