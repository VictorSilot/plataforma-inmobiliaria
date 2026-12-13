import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, CardHeader } from '@/components/ui';
import {
  PROPERTY_PURPOSE_LABELS,
  PROPERTY_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
} from '@/features/inmuebles/types';
import { LISTING_STATUS_BADGE, LISTING_STATUS_LABELS } from '../types';
import {
  useAllListingStats,
  usePublishableProperties,
  usePublishListing,
  useUnpublishListing,
  useUpdateListing,
} from '../hooks';

/**
 * Painel de controle de publicação (Etapa 13, com sessão).
 *
 * Quais imóveis estão publicados, desde quando, e suas estatísticas.
 * Publicar exige imóvel disponível; despublicar retira o anúncio
 * do portal imediatamente.
 *
 * As estatísticas NÃO são um juízo de qualidade: os cliques, sozinhos,
 * não indicam interesse real. O painel mostra sempre visitas, cliques e
 * consultas juntos, e a leitura que importa é quantas consultas
 * chegaram em relação a quantas visitas o anúncio recebeu.
 */
export function PublishControlPage() {
  const { company, companyId } = useCurrentCompany();
  const propertiesQuery = usePublishableProperties(companyId);
  const statsQuery = useAllListingStats(companyId);
  const publishMutation = usePublishListing(companyId);
  const unpublishMutation = useUnpublishListing(companyId);
  const updateMutation = useUpdateListing(companyId);
  const [error, setError] = useState<string | null>(null);

  const rows = propertiesQuery.data ?? [];
  const statsByListing = statsQuery.data ?? new Map();

  async function handlePublish(propertyId: string) {
    setError(null);
    try {
      await publishMutation.mutateAsync({ propertyId });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível publicar o imóvel.');
    }
  }

  async function handleUnpublish(listingId: string) {
    setError(null);
    try {
      await unpublishMutation.mutateAsync(listingId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível despublicar o anúncio.');
    }
  }

  async function handleToggleFeatured(listingId: string, isFeatured: boolean) {
    setError(null);
    try {
      await updateMutation.mutateAsync({ listingId, input: { isFeatured: !isFeatured } });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível atualizar o anúncio.');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Portal público</h1>
        <p className="text-slate-600">
          {company?.trade_name ?? company?.legal_name ?? ''} · Quais imóveis estão publicados e
          desde quando.
        </p>
      </div>

      <Alert variant="info">
        Os cliques, sozinhos, não indicam qualidade: um anúncio pode receber muitos cliques e nenhuma
        consulta. Avalie as consultas recebidas em relação às visitas: esse é o sinal de interesse
        real.
      </Alert>

      {error && <Alert variant="error">{error}</Alert>}
      {propertiesQuery.isError && (
        <Alert variant="error">Não foi possível carregar os imóveis.</Alert>
      )}

      <Card>
        <CardHeader
          title="Publicação de imóveis"
          subtitle="Publicar exige que o imóvel esteja disponível. Ao ser alugado ou vendido, o anúncio é retirado automaticamente."
          actions={
            <Link to="/portal" target="_blank" rel="noreferrer">
              <Button variant="secondary">Ver portal público</Button>
            </Link>
          }
        />
        <CardBody className="px-0 py-0">
          {propertiesQuery.isLoading ? (
            <p className="px-5 py-4 text-sm text-slate-500">Carregando…</p>
          ) : rows.length === 0 ? (
            <p className="px-5 py-4 text-sm text-slate-500">
              Ainda não há imóveis cadastrados.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="px-5 py-3 font-medium">Imóvel</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 font-medium">Publicado desde</th>
                    <th className="px-5 py-3 font-medium">Visitas · Cliques · Consultas</th>
                    <th className="px-5 py-3 font-medium">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const listing = row.listing;
                    const stats = listing ? statsByListing.get(listing.id) : undefined;
                    const isPublished = listing?.status === 'published';
                    const propertyNotAvailable = isPublished && row.status !== 'available';
                    return (
                      <tr key={row.id} className="border-b border-slate-100">
                        <td className="px-5 py-3">
                          <p className="font-medium text-slate-900">
                            {row.code} · {row.title}
                          </p>
                          <p className="text-xs text-slate-500">
                            {PROPERTY_TYPE_LABELS[row.type as keyof typeof PROPERTY_TYPE_LABELS]} ·{' '}
                            {PROPERTY_PURPOSE_LABELS[row.purpose as keyof typeof PROPERTY_PURPOSE_LABELS]} ·{' '}
                            {PROPERTY_STATUS_LABELS[row.status as keyof typeof PROPERTY_STATUS_LABELS] ??
                              row.status}
                          </p>
                          {propertyNotAvailable && (
                            <p className="mt-1 text-xs font-medium text-amber-700">
                              Publicado, mas o imóvel não está mais disponível: ele não aparece no
                              portal. Despublique-o ou torne-o disponível novamente.
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-3">
                          {listing ? (
                            <Badge variant={LISTING_STATUS_BADGE[listing.status]}>
                              {LISTING_STATUS_LABELS[listing.status]}
                            </Badge>
                          ) : (
                            <Badge variant="default">Sem anúncio</Badge>
                          )}
                        </td>
                        <td className="px-5 py-3 text-slate-700">
                          {listing?.published_at
                            ? new Date(listing.published_at).toLocaleDateString('pt-BR')
                            : '—'}
                        </td>
                        <td className="px-5 py-3 text-slate-700">
                          {stats
                            ? `${stats.views_count} · ${stats.clicks_count} · ${stats.contacts_count}`
                            : '—'}
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex flex-wrap gap-2">
                            {isPublished ? (
                              <>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => handleUnpublish(listing.id)}
                                  loading={unpublishMutation.isPending}
                                >
                                  Despublicar
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() =>
                                    handleToggleFeatured(listing.id, listing.is_featured)
                                  }
                                >
                                  {listing.is_featured ? 'Remover destaque' : 'Destacar'}
                                </Button>
                                <Link to={`/portal/${listing.id}`} target="_blank" rel="noreferrer">
                                  <Button variant="ghost" size="sm">
                                    Ver no portal
                                  </Button>
                                </Link>
                              </>
                            ) : (
                              <Button
                                size="sm"
                                onClick={() => handlePublish(row.id)}
                                loading={publishMutation.isPending}
                                disabled={row.status !== 'available'}
                                title={
                                  row.status !== 'available'
                                    ? 'Só é possível publicar um imóvel disponível.'
                                    : undefined
                                }
                              >
                                Publicar
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      <p className="text-xs text-slate-500">
        Preço de referência: os valores de venda e aluguel são editados na ficha do imóvel,
        não aqui. O portal mostra apenas os dados públicos (sem proprietário, sem endereço exato
        e sem valores internos).
      </p>
    </div>
  );
}
