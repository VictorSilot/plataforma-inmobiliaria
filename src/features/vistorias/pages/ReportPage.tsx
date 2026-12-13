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
 * Relatório de vistoria em PDF (Etapa 8).
 *
 * Gera o relatório com pdf-lib a partir dos dados reais da
 * vistoria (itens, fotos, confirmações) e, se é de saída e existe
 * a de entrada, com a comparação entrada/saída. O relatório registra
 * fatos e diferenças: não avalia danos em dinheiro nem conclui
 * automaticamente sobre desgaste ou responsabilidade.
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

  // Dados enriquecidos (imóvel, locação e inspetor resolvidos) para
  // o cabeçalho do relatório.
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
    if (!inspection) return 'relatorio-vistoria.pdf';
    return `relatorio-vistoria-${INSPECTION_TYPE_LABELS[inspection.type].toLowerCase()}-${inspection.id.slice(0, 8)}.pdf`;
  }, [inspection]);

  async function generate() {
    if (!inspection || !companyId) return;
    setGenerating(true);
    setError(null);
    try {
      const bytes = await buildInspectionReportPdf({
        inspection,
        items: inspection.items,
        companyName: company?.trade_name ?? company?.legal_name ?? 'Imobiliária',
        propertyTitle: enriched?.property_title ?? 'Imóvel',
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
      setError(err instanceof Error ? err.message : 'Não foi possível gerar o relatório.');
    } finally {
      setGenerating(false);
    }
  }

  // Gera o relatório ao carregar (e novamente quando chegam a
  // contraparte e os dados enriquecidos). As dependências são
  // intencionalmente um subconjunto: `generate` é excluído para não
  // regenerar em cada render (é recriado em cada render).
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

  // Limpeza ao desmontar: libera o object URL do PDF.
  useEffect(
    () => () => {
      if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    },
    [],
  );

  if (inspectionQuery.isLoading) {
    return <p className="text-slate-600">Carregando vistoria…</p>;
  }
  if (!inspection) {
    return <Alert variant="error">A vistoria não existe ou não pertence a esta empresa.</Alert>;
  }

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'appraiser']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Relatório de vistoria de {INSPECTION_TYPE_LABELS[inspection.type].toLowerCase()}
            </h1>
            <p className="text-slate-600">
              {inspection.items.length} item(ns)
              {comparison ? ` · Comparação com a vistoria de entrada incluída` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={!pdfBytes || generating}
              onClick={() => pdfBytes && downloadPdfBytes(pdfBytes, fileName)}
            >
              Baixar PDF
            </Button>
            <Link to={`/vistorias/${inspection.id}`}>
              <Button variant="secondary">Voltar à ficha</Button>
            </Link>
          </div>
        </div>

        {error && <Alert variant="error">{error}</Alert>}
        {generating && <p className="text-slate-600">Gerando relatório…</p>}

        <Card>
          <CardHeader
            title="Pré-visualização do relatório"
            subtitle="O relatório registra fatos e diferenças. Não avalia danos em dinheiro nem conclui automaticamente sobre desgaste normal, dano preexistente ou dano posterior."
          />
          <CardBody>
            {pdfUrl ? (
              <iframe title="Relatório de vistoria em PDF" src={pdfUrl} className="h-[70vh] w-full rounded-lg border border-slate-200" />
            ) : (
              <p className="text-slate-600">
                {generating ? 'Gerando…' : 'O relatório ainda não está pronto.'}
              </p>
            )}
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
