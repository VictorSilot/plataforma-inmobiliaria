import type {
  PropertyPurpose,
  PropertyType,
} from '@/features/inmuebles/types';

/**
 * Contenido de la página principal pública (Etapa 17).
 *
 * Todo el contenido viene del sitio de referencia de Victor
 * (https://corretora-mariel-lopez.vercel.app/, repo
 * Corretora-Mariel-Lopez-public): los textos, los colores y la
 * tipografía se copian de sus componentes de página pública
 * (src/components/home/* y src/components/layout/*). Nada de esto es
 * un dato de negocio del sistema: es el texto de la web pública.
 *
 * COLORES EXACTOS DEL SITIO DE REFERENCIA (su index.css):
 *  - Azul marino (primary): hsl(222 47% 15%) = #141f38.
 *  - Dorado (secondary/accent): hsl(45 93% 47%) = #e7b008.
 *  - Dorado claro: hsl(45 100% 70%) = #ffd966.
 *  - Fondo: hsl(220 20% 97%) = #f5f6f8.
 *  - Tipografía display: "Playfair Display", Georgia, serif.
 *
 * PENDIENTE DE CONFIRMAR POR VICTOR (ver STAGE_LOG, Etapa 17):
 *  - Las estadísticas del héroe (500+, 1.2k+, 98%) son las del sitio
 *    de referencia; no están verificadas contra datos reales.
 *  - «CRECI/MS 12345» es el sello del sitio de referencia (un
 *    marcador, no un número real). Los textos «Registro CRECI não
 *    configurado» / «Registro CNAI não configurado» son también del
 *    sitio de referencia: hay que sustituirlos por los números reales.
 *  - Los enlaces de Instagram/Facebook del sitio de referencia son
 *    marcadores (instagram.com/seuusuario, facebook.com/suapagina):
 *    NO se copian. Solo el WhatsApp usa el teléfono real de abajo.
 *  - La sección «Conheça Mariel López» no tiene texto en el sitio de
 *    referencia (su about_text está vacío): no se inventa ninguna
 *    biografía; Victor debe aportar el texto, la foto y el texto
 *    secundario.
 */

/** Azul marino del sitio de referencia (primary). */
export const NAVY = '#141f38';
/** Dorado del sitio de referencia (secondary / accent). */
export const GOLD = '#e7b008';
/** Dorado claro del sitio de referencia (para gradientes). */
export const GOLD_LIGHT = '#ffd966';
/** Dorado oscuro, legible como texto pequeño sobre blanco. */
export const GOLD_DARK = '#a67c08';
/** Fondo claro del sitio de referencia (background). */
export const PAGE_BACKGROUND = '#f5f6f8';

/** Teléfono real de la inmobiliaria (del sitio de referencia). */
export const AGENCY_PHONE_DISPLAY = '(67) 99204-0452';
/** Solo dígitos, sin código de país (el enlace wa.me añade +55). */
export const AGENCY_PHONE_DIGITS = '67992040452';
export const AGENCY_EMAIL = 'mariellopez@creci.org.br';
export const AGENCY_CITY = 'Campo Grande, MS';
export const AGENCY_HOURS = 'Seg-Sex: 8h-18h | Sáb: 8h-12h';
export const AGENCY_NAME = 'Corretora Mariel López';

/** Soporte técnico del pie (del sitio de referencia; es el propio Victor). */
export const SUPPORT_PHONE_DISPLAY = '(67) 99203-2925';
export const SUPPORT_PHONE_DIGITS = '67992032925';
export const SUPPORT_EMAIL = 'contato@vscodex.com.br';
export const SUPPORT_WEBSITE = 'https://vscodex.com.br';
export const SUPPORT_COMPANY = 'VSCODEX';

/**
 * Fotos del héroe: las mismas tres fotos de stock públicas que rota
 * el sitio de referencia (Unsplash, URLs estables), en el mismo orden.
 */
export const HERO_IMAGES: ReadonlyArray<string> = [
  'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?w=1920&q=80',
  'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=1920&q=80',
  'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?w=1920&q=80',
];

/**
 * Foto genérica de un inmueble sin foto de portada: la misma que usa
 * como reserva la tarjeta del sitio de referencia. Es un marcador de
 * interfaz, no la foto de un inmueble real.
 */
export const LISTING_PHOTO_FALLBACK =
  'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?w=800&q=80';

/** Estadísticas del héroe (del sitio de referencia; sin verificar). */
export const HERO_STATS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '500+', label: 'Imóveis' },
  { value: '1.2k+', label: 'Clientes' },
  { value: '98%', label: 'Satisfação' },
];

/** Valores de la sección «Conheça Mariel López» (del sitio de referencia). */
export const ABOUT_VALUES: ReadonlyArray<string> = [
  'Transparência',
  'Dedicação',
  'Compromisso',
  'Excelência',
];

export interface AgencyService {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  /** «Quando contratar:» — texto exacto del sitio de referencia. */
  situations: string[];
  registrationLabel: string;
  /** Texto del sitio de referencia: un marcador, no un número real. */
  registrationNote: string;
  whatsappMessage: string;
}

/** Servicios del sitio de referencia, con su texto exacto. */
export const AGENCY_SERVICES: ReadonlyArray<AgencyService> = [
  {
    id: 'corretora',
    title: 'Corretora Pública',
    subtitle: 'Compra, Venda e Locação de Imóveis',
    description:
      'Serviço completo de intermediação imobiliária, auxiliando na compra, venda e locação de imóveis residenciais, comerciais e rurais.',
    situations: [
      'Comprar ou vender um imóvel',
      'Alugar um imóvel residencial ou comercial',
      'Avaliar o valor de mercado de uma propriedade',
      'Regularizar documentação imobiliária',
    ],
    registrationLabel: 'Registro CRECI',
    registrationNote: 'Registro CRECI não configurado',
    whatsappMessage: 'Olá! Gostaria de solicitar o serviço de Corretora Pública.',
  },
  {
    id: 'perita',
    title: 'Perita Judicial Imobiliária',
    subtitle: 'Avaliações Técnicas e Perícias',
    description:
      'Elaboração de laudos técnicos e perícias imobiliárias para processos judiciais, inventários, partilhas e disputas de valores.',
    situations: [
      'Processos judiciais envolvendo imóveis',
      'Inventários e partilhas de bens',
      'Contestação de valores de IPTU ou ITBI',
      'Disputas sobre valores de aluguel ou compra',
    ],
    registrationLabel: 'Registro CNAI',
    registrationNote: 'Registro CNAI não configurado',
    whatsappMessage: 'Olá! Gostaria de solicitar o serviço de Perita Judicial Imobiliária.',
  },
];

/** Etiquetas en portugués para las tarjetas públicas (el panel sigue en español). */
export const PROPERTY_TYPE_LABELS_PT: Record<PropertyType, string> = {
  house: 'Casa',
  apartment: 'Apartamento',
  land: 'Terreno',
  commercial: 'Comercial',
  rural: 'Rural',
  studio: 'Estúdio',
  townhouse: 'Casa geminada',
  other: 'Outro',
};

export const PROPERTY_PURPOSE_LABELS_PT: Record<PropertyPurpose, string> = {
  sale: 'Venda',
  rent: 'Aluguel',
  sale_and_rent: 'Venda e aluguel',
  administration: 'Administração',
  appraisal: 'Avaliação',
  capture: 'Captação',
};

/**
 * Precio de un anuncio público como lo muestra la tarjeta del sitio
 * de referencia: reales brasileños sin decimales («R$ 650.000»).
 */
export function formatListingPrice(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 0,
  }).format(value);
}
