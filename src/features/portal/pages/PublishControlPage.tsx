import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, CardHeader } from '@/components/ui';
import { PROPERTY_PURPOSE_LABELS, PROPERTY_TYPE_LABELS } from '@/features/inmuebles/types';
import { LISTING_STATUS_BADGE, LISTING_STATUS_LABELS } from '../types';
import {
  useAllListingStats,
  usePublishableProperties,
  usePublishListing,
  useUnpublishListing,
  useUpdateListing,
} from '../hooks';

/**
 * Panel de control de publicación (Etapa 13, con sesión).
 *
 * Qué inmuebles están publicados, desde cuándo, y sus estadísticas.
 * Publicar exige inmueble disponible; despublicar retira el anuncio
 * del portal de inmediato.
 *
 * Las estadísticas NO son un juicio de calidad: los clics por sí solos
 * no indican interés real. El panel muestra siempre visitas, clics y
 * consultas juntas, y la lectura que importa es cuántas consultas
 * llegaron frente a cuántas visitas recibió el anuncio.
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
      setError(err instanceof Error ? err.message : 'No se pudo publicar el inmueble.');
    }
  }

  async function handleUnpublish(listingId: string) {
    setError(null);
    try {
      await unpublishMutation.mutateAsync(listingId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo despublicar el anuncio.');
    }
  }

  async function handleToggleFeatured(listingId: string, isFeatured: boolean) {
    setError(null);
    try {
      await updateMutation.mutateAsync({ listingId, input: { isFeatured: !isFeatured } });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el anuncio.');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Portal público</h1>
        <p className="text-slate-600">
          {company?.trade_name ?? company?.legal_name ?? ''} · Qué inmuebles están publicados y
          desde cuándo.
        </p>
      </div>

      <Alert variant="info">
        Los clics por sí solos no indican calidad: un anuncio puede recibir muchos clics y ninguna
        consulta. Valora las consultas recibidas frente a las visitas: esa es la señal de interés
        real.
      </Alert>

      {error && <Alert variant="error">{error}</Alert>}
      {propertiesQuery.isError && (
        <Alert variant="error">No se pudieron cargar los inmuebles.</Alert>
      )}

      <Card>
        <CardHeader
          title="Publicación de inmuebles"
          subtitle="Publicar exige que el inmueble esté disponible. Al alquilarse o venderse, el anuncio se retira solo."
          actions={
            <Link to="/portal" target="_blank" rel="noreferrer">
              <Button variant="secondary">Ver portal público</Button>
            </Link>
          }
        />
        <CardBody className="px-0 py-0">
          {propertiesQuery.isLoading ? (
            <p className="px-5 py-4 text-sm text-slate-500">Cargando…</p>
          ) : rows.length === 0 ? (
            <p className="px-5 py-4 text-sm text-slate-500">
              Todavía no hay inmuebles registrados.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="px-5 py-3 font-medium">Inmueble</th>
                    <th className="px-5 py-3 font-medium">Estado</th>
                    <th className="px-5 py-3 font-medium">Publicado desde</th>
                    <th className="px-5 py-3 font-medium">Visitas · Clics · Consultas</th>
                    <th className="px-5 py-3 font-medium">Acciones</th>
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
                            {row.status}
                          </p>
                          {propertyNotAvailable && (
                            <p className="mt-1 text-xs font-medium text-amber-700">
                              Publicado pero el inmueble ya no está disponible: no se ve en el
                              portal. Despublícalo o vuelve a ponerlo disponible.
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-3">
                          {listing ? (
                            <Badge variant={LISTING_STATUS_BADGE[listing.status]}>
                              {LISTING_STATUS_LABELS[listing.status]}
                            </Badge>
                          ) : (
                            <Badge variant="default">Sin anuncio</Badge>
                          )}
                        </td>
                        <td className="px-5 py-3 text-slate-700">
                          {listing?.published_at
                            ? new Date(listing.published_at).toLocaleDateString('es-ES')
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
                                  {listing.is_featured ? 'Quitar destacado' : 'Destacar'}
                                </Button>
                                <Link to={`/portal/${listing.id}`} target="_blank" rel="noreferrer">
                                  <Button variant="ghost" size="sm">
                                    Ver en el portal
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
                                    ? 'Solo se puede publicar un inmueble disponible.'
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
        Precio de referencia: los valores de venta y alquiler se editan en la ficha del inmueble,
        no aquí. El portal muestra solo los datos públicos (sin propietario, sin dirección exacta
        y sin valores internos).
      </p>
    </div>
  );
}
