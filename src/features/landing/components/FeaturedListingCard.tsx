import { Link } from 'react-router-dom';
import { PublicPhoto } from '@/features/portal/components/PublicPhoto';
import type { PublicListingCard } from '@/features/portal/types';
import { publicMainPrice } from '@/features/portal/types';
import {
  AreaIcon,
  BathIcon,
  BedIcon,
  CarIcon,
  HeartIcon,
  MapPinIcon,
} from './icons';
import {
  LISTING_PHOTO_FALLBACK,
  PROPERTY_PURPOSE_LABELS_PT,
  PROPERTY_TYPE_LABELS_PT,
  formatListingPrice,
} from '../content';

/**
 * Card de um imóvel em destaque na página inicial (Etapa 17).
 *
 * Copia o card do site de referência (seu PropertyCard): foto com
 * preço e selos por cima, título, bairro e cidade, e características
 * com ícones. O botão de favorito é um botão separado do card (não
 * aninhado no link): marca o imóvel como favorito apenas no
 * navegador do visitante (ver useFavorites). Sem foto de capa, o
 * card usa a mesma foto genérica de reserva do site de referência.
 *
 * Diferenças em relação à referência (adaptações, não mudanças de design):
 *  - O card leva para /portal/:listingId (a ficha pública desta
 *    plataforma), não para /imovel/:id.
 *  - O favorito não é salvo em uma tabela do Supabase (esta
 *    plataforma não tem tabela de favoritos e a Etapa 17 não toca o
 *    esquema): vive apenas no localStorage do visitante.
 *  - O preço usa o preço principal do anúncio (venda ou aluguel)
 *    e o selo de operação vem de `purpose`.
 */
export function FeaturedListingCard({
  card,
  isFavorite,
  onToggleFavorite,
}: {
  card: PublicListingCard;
  isFavorite: boolean;
  onToggleFavorite: (listingId: string) => void;
}) {
  const { listing, property, coverPhotoPath } = card;
  const price = publicMainPrice(property);
  const title = listing.public_title ?? property.title;
  const operation =
    property.purpose === 'rent'
      ? { label: 'Locação', className: 'bg-blue-500/10 text-blue-600 border-blue-500/30' }
      : property.purpose === 'sale_and_rent'
        ? { label: 'Venda e Locação', className: 'bg-purple-500/10 text-purple-600 border-purple-500/30' }
        : { label: 'Venda', className: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30' };

  return (
    <article className="group relative overflow-hidden rounded-2xl border border-slate-200/50 bg-white shadow-elegant transition-all duration-300 hover:-translate-y-1 hover:border-[#e7b008]/30">
      <Link to={`/portal/${listing.id}`} className="block">
        {/* Foto com preço e selos por cima */}
        <div className="relative aspect-[4/3] overflow-hidden">
          {coverPhotoPath ? (
            <PublicPhoto
              storagePath={coverPhotoPath}
              alt={title}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
            />
          ) : (
            <img
              src={LISTING_PHOTO_FALLBACK}
              alt={title}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
              loading="lazy"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />

          <div className="absolute left-4 top-4 flex gap-2">
            <span className="rounded-md border border-green-500/20 bg-green-500/10 px-2 py-1 text-xs font-medium text-green-600">
              Disponível
            </span>
            {listing.is_featured && (
              <span className="rounded-md border border-[#e7b008] bg-[#e7b008]/90 px-2 py-1 text-xs font-medium text-[#141f38]">
                Destaque
              </span>
            )}
          </div>

          <div className="absolute bottom-4 left-4 text-2xl font-bold text-white">
            {price !== null ? formatListingPrice(price) : 'Consultar valor'}
          </div>

          <div className="absolute bottom-4 right-4 flex flex-col items-end gap-1">
            <span
              className={`rounded-md border px-2 py-1 text-xs font-medium ${operation.className}`}
            >
              {operation.label}
            </span>
            <span className="rounded-md bg-white/90 px-2 py-1 text-xs font-medium text-slate-900">
              {PROPERTY_TYPE_LABELS_PT[property.type]}
            </span>
          </div>
        </div>

        {/* Conteúdo */}
        <div className="p-5">
          <h3 className="mb-2 line-clamp-1 text-lg font-semibold text-slate-900 transition-colors group-hover:text-[#e7b008]">
            {title}
          </h3>

          <p className="mb-4 flex items-center gap-1 text-sm text-slate-500">
            <MapPinIcon className="h-4 w-4 shrink-0" />
            <span className="line-clamp-1">
              {[property.address_neighborhood, property.address_city, property.address_state]
                .filter(Boolean)
                .join(', ') || 'Campo Grande'}
            </span>
          </p>

          <div className="flex items-center gap-4 text-sm text-slate-500">
            {property.bedrooms > 0 && (
              <span className="flex items-center gap-1.5">
                <BedIcon className="h-4 w-4" />
                {property.bedrooms}
              </span>
            )}
            {property.bathrooms > 0 && (
              <span className="flex items-center gap-1.5">
                <BathIcon className="h-4 w-4" />
                {property.bathrooms}
              </span>
            )}
            {property.garages > 0 && (
              <span className="flex items-center gap-1.5">
                <CarIcon className="h-4 w-4" />
                {property.garages}
              </span>
            )}
            {property.total_area_m2 ? (
              <span className="flex items-center gap-1.5">
                <AreaIcon className="h-4 w-4" />
                {property.total_area_m2}m²
              </span>
            ) : null}
          </div>
          <p className="mt-3 text-xs text-slate-500">
            {PROPERTY_PURPOSE_LABELS_PT[property.purpose]}
            {property.purpose === 'rent' ? ' · aluguel mensal' : ''}
          </p>
        </div>
      </Link>

      <button
        type="button"
        aria-label={
          isFavorite
            ? `Remover «${title}» dos favoritos`
            : `Adicionar «${title}» aos favoritos`
        }
        aria-pressed={isFavorite}
        title={isFavorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
        onClick={() => onToggleFavorite(listing.id)}
        className={`absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md transition-all ${
          isFavorite
            ? 'bg-red-500 text-white hover:bg-red-600'
            : 'bg-white/20 text-white hover:bg-white/30'
        }`}
      >
        <HeartIcon className="h-5 w-5" filled={isFavorite} />
      </button>
    </article>
  );
}
