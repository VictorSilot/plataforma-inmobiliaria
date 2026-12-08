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
 * Vista previa y descarga del PTAM (Etapa 10).
 *
 * Muestra exactamente lo mismo que el PDF: datos del evaluador (con
 * CRECI), del inmueble, de los comparables con sus fuentes, memoria de
 * cálculo y valor concluido. Si el PTAM es un BORRADOR, la página lo
 * dice en grande y el PDF también: nunca se presenta como final.
 *
 * Sin valor concluido no hay PTAM que generar: el botón de descarga
 * no aparece y la página explica qué falta (no es un botón
 * decorativo: la acción no existe hasta que hay algo que descargar).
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
      const code = data.valuation.property_code ?? 'evaluacion';
      downloadPdfBytes(bytes, `PTAM-${code}-${data.isApproved ? 'aprobado' : 'borrador'}.pdf`);
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : 'No se pudo generar el PDF del PTAM.');
    } finally {
      setDownloading(false);
    }
  }

  if (ptamQuery.isLoading) {
    return <p className="text-slate-600">Cargando…</p>;
  }

  if (!data) {
    return (
      <div className="space-y-4">
        <Alert variant="error">La evaluación no existe o no pertenece a esta empresa.</Alert>
        <Link to="/evaluaciones" className="text-emerald-700 hover:underline">
          Volver a evaluaciones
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
              PTAM — {v.property_title ?? 'Evaluación inmobiliaria'}
            </h1>
            <p className="text-slate-600">
              {v.property_code ?? '—'} · {VALUATION_PURPOSE_LABELS[v.purpose]} ·{' '}
              {VALUATION_METHOD_LABELS[v.method]}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={`/evaluaciones/${v.id}`}>
              <Button variant="secondary">Volver a la ficha</Button>
            </Link>
            {hasConclusion && (
              <Button onClick={() => void onDownload()} loading={downloading}>
                Descargar PTAM en PDF
              </Button>
            )}
          </div>
        </div>

        {downloadError && <Alert variant="error">{downloadError}</Alert>}

        {data.isApproved ? (
          <Alert variant="info">
            PTAM APROBADO por {v.approved_by_name ?? '—'} el {formatDateTime(v.approved_at)}.
          </Alert>
        ) : (
          <Alert variant="error">
            BORRADOR — PENDIENTE DE APROBACIÓN. Este documento no es un PTAM final: solo es final
            cuando un profesional cualificado lo aprueba en la ficha de la evaluación.
          </Alert>
        )}

        {!hasConclusion && (
          <Alert variant="error">
            Todavía no hay valor concluido: guarda el cálculo en la ficha de la evaluación para poder
            generar el PTAM.
          </Alert>
        )}

        <Card>
          <CardHeader title="Datos de la evaluación" />
          <CardBody>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="font-medium text-slate-700">Solicitante</dt>
                <dd className="text-slate-900">{v.requester_name}</dd>
              </div>
              <div>
                <dt className="font-medium text-slate-700">Fecha de solicitud</dt>
                <dd className="text-slate-900">{formatDate(v.requested_at)}</dd>
              </div>
              <div>
                <dt className="font-medium text-slate-700">Evaluador</dt>
                <dd className="text-slate-900">
                  {v.appraiser_name ?? 'Sin asignar'}
                  {v.appraiser_creci ? ` · CRECI ${v.appraiser_creci}` : ''}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-slate-700">Datos de mercado</dt>
                <dd className="text-slate-900">
                  {v.market_data.indice_referencia ?? 'Sin índice de referencia'}
                </dd>
                <dd className="text-slate-600">
                  {v.market_data.fuente_datos_mercado ?? 'Sin fuente de datos de mercado'}
                </dd>
              </div>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Inmueble evaluado" />
          <CardBody>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="font-medium text-slate-700">Inmueble</dt>
                <dd className="text-slate-900">
                  {v.property_title ?? 'Sin inmueble vinculado'} ({v.property_code ?? '—'})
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
                  Área total: {v.property_total_area_m2 ?? '—'} m² · Construida:{' '}
                  {v.property_built_area_m2 ?? '—'} m² · Dormitorios: {v.property_bedrooms ?? '—'}
                </dd>
              </div>
            </dl>
            {data.photos.length > 0 && (
              <p className="mt-3 text-sm text-slate-600">
                Fotos registradas del inmueble: {data.photos.length} (ver ficha del inmueble en la
                plataforma).
              </p>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Comparables (con fuente)" />
          <CardBody>
            {data.rows.length === 0 ? (
              <p className="text-sm text-slate-600">
                Sin comparables vinculados todavía. Sin comparables no hay cálculo ni valor estimado.
              </p>
            ) : (
              <Table headers={['Comparable', 'Fuente', 'Características', 'Valor', 'Fecha del dato']}>
                {data.rows.map((row) => {
                  const c = row.comparable;
                  return (
                    <TableRow key={c.id}>
                      <TableCell>
                        <span className="font-medium text-slate-900">
                          {c.address_neighborhood ?? 'Sin barrio'}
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
                          {c.bedrooms !== null ? ` · ${c.bedrooms} dorm.` : ''}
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
          note="La memoria de cálculo guardada. El PDF lleva esta misma memoria."
        />

        <Card>
          <CardHeader title="Valor concluido" />
          <CardBody>
            <p className="text-lg">
              Valor concluido:{' '}
              <strong className="text-emerald-800">{data.conclusionFormatted}</strong>
            </p>
            {v.conclusion_notes && <p className="mt-2 text-sm text-slate-700">{v.conclusion_notes}</p>}
            <p className="mt-3">
              <Badge variant={data.isApproved ? 'success' : 'warning'}>
                {data.isApproved ? 'PTAM aprobado' : 'PTAM en borrador'}
              </Badge>
            </p>
            {data.isApproved && (
              <p className="mt-2 text-sm text-slate-600">
                Aprobado por {v.approved_by_name ?? '—'} el {formatDateTime(v.approved_at)}.
              </p>
            )}
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
