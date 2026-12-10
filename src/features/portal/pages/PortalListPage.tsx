import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert, Badge, Button, Card, CardBody, Field, Input, Select } from '@/components/ui';
import { formatBRL } from '@/lib/utils';
import {
  PROPERTY_PURPOSE_LABELS,
  PROPERTY_TYPE_LABELS,
  type PropertyType,
} from '@/features/inmuebles/types';
import type { PortalFilters } from '../types';
import { publicMainPrice } from '../types';
import { useCompanyPublicContact, usePublicListings } from '../hooks';
import { PublicPhoto } from '../components/PublicPhoto';

/** Tipos de inmueble válidos para el parámetro `type` de la URL. */
const URL_PROPERTY_TYPES: readonly PropertyType[] = [
  'house',
  'apartment',
  'land',
  'commercial',
  'studio',
  'townhouse',
  'rural',
  'other',
];

/**
 * Palabras en portugués que el pie de la página principal usa en
 * `/portal?type=...` (las mismas que el pie del sitio de referencia:
 * casa, apartamento, comercial). Se aceptan además de los valores de
 * enum en inglés; el filtro interno sigue siendo el enum.
 */
const PORTUGUESE_TYPE_WORDS: Record<string, PropertyType> = {
  casa: 'house',
  apartamento: 'apartment',
  terreno: 'land',
  comercial: 'commercial',
  studio: 'studio',
  estúdio: 'studio',
  estudio: 'studio',
  'casa adosada': 'townhouse',
  rural: 'rural',
  outro: 'other',
};

/**
 * Filtros iniciales desde la URL (Etapa 17): la búsqueda de la página
 * principal navega a `/portal?q=...` y los enlaces del pie de la
 * página principal a `/portal?type=...`. Sin parámetros, sin filtros.
 * Función pura y testeable.
 */
export function portalFiltersFromSearchParams(params: URLSearchParams): PortalFilters {
  const filters: PortalFilters = {};
  const q = params.get('q')?.trim();
  if (q) filters.text = q;
  const type = (params.get('type') ?? '').trim().toLowerCase();
  if ((URL_PROPERTY_TYPES as readonly string[]).includes(type)) {
    filters.type = type as PropertyType;
  } else if (type && PORTUGUESE_TYPE_WORDS[type]) {
    filters.type = PORTUGUESE_TYPE_WORDS[type];
  }
  return filters;
}

/**
 * Portal público: lista de inmuebles publicados (Etapa 13).
 *
 * Página PÚBLICA: renderiza sin sesión (cliente anónimo). No usa
 * AppLayout ni useCurrentUser: la empresa se resuelve desde el primer
 * anuncio (v1: una sola empresa; el portal multi-empresa con slug es
 * trabajo posterior, ver routes.tsx).
 */
export function PortalListPage() {
  const [searchParams] = useSearchParams();
  const [filters, setFilters] = useState<PortalFilters>(() =>
    portalFiltersFromSearchParams(searchParams),
  );
  const [draft, setDraft] = useState<PortalFilters>(filters);
  const listingsQuery = usePublicListings(filters);
  const cards = listingsQuery.data ?? [];
  const companyId = cards[0]?.listing.company_id ?? null;
  const companyQuery = useCompanyPublicContact(companyId);
  const companyName = companyQuery.data?.trade_name ?? 'Portal inmobiliario';

  // Si se navega a /portal con otros parámetros (p. ej. desde la
  // búsqueda de la página principal), los filtros siguen a la URL.
  useEffect(() => {
    const next = portalFiltersFromSearchParams(searchParams);
    setDraft(next);
    setFilters(next);
  }, [searchParams]);

  function applyFilters() {
    setFilters(draft);
  }

  function clearFilters() {
    setDraft({});
    setFilters({});
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">{companyName}</h1>
            <p className="text-sm text-slate-600">Inmuebles disponibles</p>
          </div>
          <Link to="/login" className="text-sm text-emerald-700 hover:underline">
            Acceso del equipo
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        <Card>
          <CardBody>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Tipo de inmueble">
                <Select
                  value={draft.type ?? ''}
                  onChange={(e) =>
                    setDraft({ ...draft, type: (e.target.value || undefined) as PortalFilters['type'] })
                  }
                >
                  <option value="">Todos</option>
                  <option value="house">Casa</option>
                  <option value="apartment">Apartamento</option>
                  <option value="land">Terreno</option>
                  <option value="commercial">Local comercial</option>
                  <option value="studio">Estudio</option>
                  <option value="townhouse">Casa adosada</option>
                  <option value="rural">Rural</option>
                  <option value="other">Otro</option>
                </Select>
              </Field>
              <Field label="Operación">
                <Select
                  value={draft.purpose ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      purpose: (e.target.value || undefined) as PortalFilters['purpose'],
                    })
                  }
                >
                  <option value="">Venta y alquiler</option>
                  <option value="sale">Venta</option>
                  <option value="rent">Alquiler</option>
                </Select>
              </Field>
              <Field label="Barrio">
                <Input
                  value={draft.neighborhood ?? ''}
                  onChange={(e) => setDraft({ ...draft, neighborhood: e.target.value || undefined })}
                  placeholder="Barrio"
                />
              </Field>
              <Field label="Ciudad">
                <Input
                  value={draft.city ?? ''}
                  onChange={(e) => setDraft({ ...draft, city: e.target.value || undefined })}
                  placeholder="Ciudad"
                />
              </Field>
              <Field label="Valor mínimo (R$)">
                <Input
                  type="number"
                  min={0}
                  value={draft.minValue ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      minValue: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  placeholder="0"
                />
              </Field>
              <Field label="Valor máximo (R$)">
                <Input
                  type="number"
                  min={0}
                  value={draft.maxValue ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      maxValue: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  placeholder="Sin límite"
                />
              </Field>
            </div>
            <div className="mt-4 flex gap-2">
              <Button onClick={applyFilters}>Buscar</Button>
              <Button variant="secondary" onClick={clearFilters}>
                Limpiar filtros
              </Button>
            </div>
          </CardBody>
        </Card>

        {listingsQuery.isError && (
          <Alert variant="error">No se pudieron cargar los inmuebles publicados.</Alert>
        )}

        {listingsQuery.isLoading ? (
          <p className="text-sm text-slate-500">Cargando inmuebles…</p>
        ) : cards.length === 0 ? (
          <Alert variant="info">
            No hay inmuebles publicados que coincidan con la búsqueda. Prueba con otros filtros.
          </Alert>
        ) : (
          <>
            <p className="text-sm text-slate-600">
              {cards.length} inmueble(s) publicado(s)
              {filters.text ? ` — búsqueda: «${filters.text}»` : ''}
            </p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {cards.map(({ listing, property, coverPhotoPath }) => {
                const price = publicMainPrice(property, filters.purpose);
                return (
                  <Link key={listing.id} to={`/portal/${listing.id}`} className="block">
                    <Card className="overflow-hidden transition-shadow hover:shadow-md">
                      <PublicPhoto
                        storagePath={coverPhotoPath}
                        alt={property.title}
                        className="h-48 w-full object-cover"
                      />
                      <CardBody>
                        <div className="mb-1 flex flex-wrap gap-1">
                          <Badge variant="success">{PROPERTY_TYPE_LABELS[property.type]}</Badge>
                          <Badge variant="info">
                            {PROPERTY_PURPOSE_LABELS[property.purpose]}
                          </Badge>
                          {listing.is_featured && <Badge variant="warning">Destacado</Badge>}
                        </div>
                        <h2 className="font-semibold text-slate-900">
                          {listing.public_title ?? property.title}
                        </h2>
                        <p className="text-sm text-slate-600">
                          {[property.address_neighborhood, property.address_city]
                            .filter(Boolean)
                            .join(' · ') || 'Campo Grande'}
                        </p>
                        <p className="mt-1 text-sm text-slate-600">
                          {property.bedrooms > 0 && `${property.bedrooms} dorm. · `}
                          {property.bathrooms} baño(s) · {property.garages} vaga(s)
                          {property.total_area_m2 ? ` · ${property.total_area_m2} m²` : ''}
                        </p>
                        <p className="mt-2 text-lg font-bold text-emerald-700">
                          {price !== null ? formatBRL(price) : 'Consultar valor'}
                        </p>
                        {property.purpose === 'rent' && (
                          <p className="text-xs text-slate-500">alquiler mensual</p>
                        )}
                      </CardBody>
                    </Card>
                  </Link>
                );
              })}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
