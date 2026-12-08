import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Button, Card, CardBody, CardHeader } from '@/components/ui';
import { RequireRole } from '@/components/guards';
import { findCounterpartInspection, getInspectionWithItems, listInspections } from '../services/inspections';
import { compareInspections } from '../services/comparison';
import { buildInspectionReportPdf, downloadPdfBytes } from '../services/report';
import { INSPECTION_TYPE_LABELS, type Inspection } from '../types';

/**
 * Informe de vistoria en PDF (Etapa 8).
 *
 * Genera el informe con pdf-lib a partir de los datos reales de la
 * vistoria (ítems, fotos, confirmaciones) y, si es de salida y existe
 * la de entrada, con la comparación entrada/salida. El informe registra
 * hechos y diferencias: no valora daños en dinero ni concluye
 * automáticamente sobre desgaste o responsabilidad.
 */

export function ReportPage() {
  const { company, companyId } = useCurrentCompany();
  const { id } = useParams<{ id: string }>();
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inspectionQuery = useQuery({
    queryKey: ['company', companyId, 'inspection', id],
    queryFn: () => getInspectionWithItems(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });
  const inspection = inspectionQuery.data ?? null;

  // Datos enriquecidos (inmueble, alquiler e inspector resueltos) para
  // el encabezado del informe.
  const enrichedQuery = useQuery({
    queryKey: ['company', companyId, 'inspections'],
    queryFn: () => listInspections(companyId as string),
    enabled: Boolean(companyId),
  });
  const enriched = enrichedQuery.data?.find((item) => item.id === id);

  const counterpartQuery = useQuery({
    queryKey: ['company', companyId, 'inspection-counterpart', id],
    queryFn: () => findCounterpartInspection(companyId as string, inspection as Inspection),
    enabled: Boolean(companyId && inspection),
  });
  const counterpart = counterpartQuery.data ?? null;

  const counterpartWithItemsQuery = useQuery({
    queryKey: ['company', companyId, 'inspection', counterpart?.id],
    queryFn: () => getInspectionWithItems(companyId as string, counterpart?.id as string),
    enabled: Boolean(companyId && counterpart),
  });
  const counterpartWithItems = counterpartWithItemsQuery.data ?? null;

  const comparison = useMemo(() => {
    if (!inspection || !counterpartWithItems) return undefined;
    const entry = inspection.type === 'entry' ? inspection : counterpartWithItems;
    const exit = inspection.type === 'exit' ? inspection : counterpartWithItems;
    if (entry.type !== 'entry' || exit.type !== 'exit') return undefined;
    return {
      entryInspection: entry,
      summary: compareInspections(entry.items, exit.items),
    };
  }, [inspection, counterpartWithItems]);

  const fileName = useMemo(() => {
    if (!inspection) return 'informe-vistoria.pdf';
    return `informe-vistoria-${INSPECTION_TYPE_LABELS[inspection.type].toLowerCase()}-${inspection.id.slice(0, 8)}.pdf`;
  }, [inspection]);

  async function generate() {
    if (!inspection || !companyId) return;
    setGenerating(true);
    setError(null);
    try {
      const bytes = await buildInspectionReportPdf({
        inspection,
        items: inspection.items,
        companyName: company?.trade_name ?? company?.legal_name ?? 'Inmobiliaria',
        propertyTitle: enriched?.property_title ?? 'Inmueble',
        propertyCode: enriched?.property_code ?? '',
        rentalLabel: enriched?.rental_label ?? null,
        inspectorName: enriched?.inspector_name ?? null,
        comparison,
      });
      const url = URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' }));
      setPdfUrl((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return url;
      });
      setPdfBytes(bytes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo generar el informe.');
    } finally {
      setGenerating(false);
    }
  }

  // Genera el informe al cargar (y de nuevo cuando llegan la
  // contraparte y los datos enriquecidos). Las dependencias son
  // intencionalmente un subconjunto: `generate` se excluye para no
  // regenerar en cada render (se recrea en cada render).
  useEffect(() => {
    if (
      inspection &&
      enriched &&
      !counterpartQuery.isLoading &&
      !counterpartWithItemsQuery.isLoading
    ) {
      void generate();
    }
  }, [inspection?.id, counterpartWithItems?.id, enriched?.id, counterpartQuery.isLoading]);

  // Limpieza al desmontar: libera el object URL del PDF.
  useEffect(
    () => () => {
      if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    },
    [],
  );

  if (inspectionQuery.isLoading) {
    return <p className="text-slate-600">Cargando vistoria…</p>;
  }
  if (!inspection) {
    return <Alert variant="error">La vistoria no existe o no pertenece a esta empresa.</Alert>;
  }

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'appraiser']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Informe de vistoria de {INSPECTION_TYPE_LABELS[inspection.type].toLowerCase()}
            </h1>
            <p className="text-slate-600">
              {inspection.items.length} ítem(es)
              {comparison ? ` · Comparación con la vistoria de entrada incluida` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={!pdfBytes || generating}
              onClick={() => pdfBytes && downloadPdfBytes(pdfBytes, fileName)}
            >
              Descargar PDF
            </Button>
            <Link to={`/vistorias/${inspection.id}`}>
              <Button variant="secondary">Volver a la ficha</Button>
            </Link>
          </div>
        </div>

        {error && <Alert variant="error">{error}</Alert>}
        {generating && <p className="text-slate-600">Generando informe…</p>}

        <Card>
          <CardHeader
            title="Vista previa del informe"
            subtitle="El informe registra hechos y diferencias. No valora daños en dinero ni concluye automáticamente sobre desgaste normal, daño preexistente o daño posterior."
          />
          <CardBody>
            {pdfUrl ? (
              <iframe title="Informe de vistoria en PDF" src={pdfUrl} className="h-[70vh] w-full rounded-lg border border-slate-200" />
            ) : (
              <p className="text-slate-600">
                {generating ? 'Generando…' : 'El informe aún no está listo.'}
              </p>
            )}
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
