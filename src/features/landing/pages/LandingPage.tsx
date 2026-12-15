import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { usePublicListings } from '@/features/portal/hooks';
import { whatsappLink as buildWhatsappLink } from '@/features/portal/services/publicPortal';
import type { PublicListingCard } from '@/features/portal/types';
import {
  ABOUT_VALUES,
  AGENCY_EMAIL,
  AGENCY_HOURS,
  AGENCY_NAME,
  AGENCY_PHONE_DIGITS,
  AGENCY_PHONE_DISPLAY,
  AGENCY_SERVICES,
  HERO_IMAGES,
  HERO_STATS,
  SUPPORT_COMPANY,
  SUPPORT_EMAIL,
  SUPPORT_PHONE_DIGITS,
  SUPPORT_PHONE_DISPLAY,
  SUPPORT_WEBSITE,
  type AgencyService,
} from '../content';
import logoMarielIcone from '@/assets/logo-mariel-icone.png';
import { useFavorites } from '../hooks';
import { FeaturedListingCard } from '../components/FeaturedListingCard';
import { ServiceRequestDialog } from '../components/ServiceRequestDialog';
import {
  ArrowRightIcon,
  AwardIcon,
  BuildingIcon,
  CalendarIcon,
  CheckIcon,
  FileCheckIcon,
  GavelIcon,
  HeartIcon,
  HomeIcon,
  MailIcon,
  MapPinIcon,
  MessageIcon,
  PhoneIcon,
  ScaleIcon,
  SearchIcon,
} from '../components/icons';

/**
 * Página inicial pública (Etapa 17).
 *
 * Replica a página pública do site de referência de Victor
 * (https://corretora-mariel-lopez.vercel.app/): cabeçalho fixo, hero
 * em tela quase cheia, «Imóveis em Destaque», serviços, «Conheça
 * Mariel López», chamada final e rodapé. A única diferença de conteúdo
 * é que os destaques são alimentados pelos anúncios PUBLICADOS pelo
 * administrador nesta plataforma (não por dados de teste nem por
 * anúncios inventados): se não houver anúncios publicados, a seção
 * mostra o estado vazio, sem quebrar.
 *
 * A página é pública: não pede sessão. A rota «/» é pública e o
 * início protegido do painel fica em «/panel» (ver src/routes.tsx).
 * Esta página está em
 * português, como o site de referência.
 *
 * Adaptações em relação ao site de referência (não são mudanças de design):
 *  - Os links do rodapé usam palavras em português
 *    (/portal?type=casa|apartamento|comercial); PortalListPage as
 *    aceita além dos valores de enum (ver seu
 *    portalFiltersFromSearchParams).
 *  - O botão de acesso diz «Administrador» e leva para /login (a
 *    referência diz «Entrar» e abre um diálogo de acesso).
 *  - «Favoritos» filtra os destaques marcados neste navegador; não
 *    há tabela de favoritos no Supabase (a Etapa 17 não toca o
 *    esquema) e o portal completo fica em /portal.
 *  - Os links de Instagram/Facebook do rodapé NÃO são copiados: no
 *    site de referência, eles são marcadores (instagram.com/seuusuario,
 *    facebook.com/suapagina), não contas reais. Só o WhatsApp usa
 *    o telefone real.
 *  - A seção «Conheça Mariel López» não mostra biografia: o site
 *    de referência não tem texto (seu about_text está vazio) e aqui nenhuma
 *    é inventada. Falta Victor fornecer texto e foto.
 *  - «CRECI/MS 12345» é o selo do site de referência (um
 *    marcador, não um número real) e «Registro CRECI não configurado» /
 *    «Registro CNAI não configurado» são seus textos: é preciso
 *    substituí-los pelos números reais.
 */

const NAV_ITEMS = [
  { label: 'Início', href: '#inicio', favorites: false },
  { label: 'Imóveis', href: '#imoveis', favorites: false },
  { label: 'Favoritos', href: '#imoveis', favorites: true },
  { label: 'Contato', href: '#contato', favorites: false },
] as const;

function whatsappLink(message: string): string {
  return buildWhatsappLink(AGENCY_PHONE_DIGITS, message) ?? '#';
}

export function LandingPage() {
  const navigate = useNavigate();
  const [searchText, setSearchText] = useState('');
  const [heroIndex, setHeroIndex] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [requestedService, setRequestedService] = useState<AgencyService | null>(null);

  const { favorites, toggleFavorite } = useFavorites();
  // O serviço já ordena destaques primeiro, depois por prioridade e
  // data de publicação; a página mostra os 6 primeiros, como o
  // site de referência (limite 6, destaques primeiro).
  const featured = usePublicListings({});

  // O hero alterna as mesmas três fotos do site de referência a cada 5 s.
  useEffect(() => {
    const timer = window.setInterval(
      () => setHeroIndex((current) => (current + 1) % HERO_IMAGES.length),
      5000,
    );
    return () => window.clearInterval(timer);
  }, []);

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    const query = searchText.trim();
    navigate(query ? `/portal?q=${encodeURIComponent(query)}` : '/portal');
  };

  const goToSection = (href: string, favorites: boolean) => {
    setFavoritesOnly(favorites);
    setMenuOpen(false);
    // scrollIntoView não existe no jsdom (testes): chamada opcional.
    document.querySelector(href)?.scrollIntoView?.({ behavior: 'smooth' });
  };

  const cards: PublicListingCard[] = (featured.data ?? []).slice(0, 6);
  const visibleCards = favoritesOnly
    ? cards.filter((card) => favorites.includes(card.listing.id))
    : cards;

  return (
    <div className="min-h-screen bg-white font-sans text-slate-900">
      {/* Cabeçalho fixo */}
      <header className="glass fixed left-0 right-0 top-0 z-50">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <a href="#inicio" className="flex items-center gap-3" aria-label={AGENCY_NAME}>
            <img
              src={logoMarielIcone}
              alt="Mariel López – Corretora de Imóveis"
              className="h-14 w-auto object-contain"
            />
            <div>
              <div className="font-display text-lg font-bold leading-none text-[#141f38]">
                Mariel López
              </div>
              <div className="text-xs font-medium uppercase tracking-widest text-[#a67c08]">
                Corretora de Imóveis
              </div>
            </div>
            <span className="hidden rounded-full bg-[#e7b008]/10 px-2 py-1 text-xs font-medium text-[#141f38] lg:inline-block">
              CRECI/MS 12345
            </span>
          </a>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Navegação principal">
            {NAV_ITEMS.map((item) => (
              <a
                key={item.label}
                href={item.href}
                onClick={(event) => {
                  event.preventDefault();
                  goToSection(item.href, item.favorites);
                }}
                className="rounded-full px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-[#141f38]/5 hover:text-[#e7b008]"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="hidden items-center gap-2 md:flex">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-[#141f38]/5 hover:text-[#141f38]"
            >
              Administrador
            </Link>
            <a
              href={whatsappLink('Olá! Gostaria de mais informações sobre imóveis.')}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-amber-500 to-yellow-400 px-4 py-2 text-sm font-semibold text-[#141f38] transition-opacity hover:opacity-90"
            >
              <MessageIcon className="h-4 w-4" />
              Fale Conosco
            </a>
          </div>

          <button
            type="button"
            className="rounded-lg p-2 text-slate-700 hover:bg-slate-100 md:hidden"
            aria-label={menuOpen ? 'Fechar menu' : 'Abrir menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? '✕' : '☰'}
          </button>
        </div>

        {menuOpen && (
          <nav
            className="border-t border-slate-200 bg-white px-4 py-3 md:hidden"
            aria-label="Navegação móvel"
          >
            {NAV_ITEMS.map((item) => (
              <a
                key={item.label}
                href={item.href}
                onClick={(event) => {
                  event.preventDefault();
                  goToSection(item.href, item.favorites);
                }}
                className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                {item.label}
              </a>
            ))}
            <Link
              to="/login"
              className="mt-2 block rounded-lg bg-[#141f38] px-3 py-2 text-center text-sm font-semibold text-white"
            >
              Administrador
            </Link>
            <a
              href={whatsappLink('Olá! Gostaria de mais informações sobre imóveis.')}
              target="_blank"
              rel="noreferrer"
              className="mt-2 block rounded-lg bg-gradient-to-r from-amber-500 to-yellow-400 px-3 py-2 text-center text-sm font-semibold text-[#141f38]"
            >
              Fale Conosco
            </a>
          </nav>
        )}
      </header>

      {/* Hero */}
      <section id="inicio" className="relative h-[90vh] min-h-[600px] overflow-hidden">
        {HERO_IMAGES.map((src, index) => (
          <img
            key={src}
            src={src}
            alt=""
            aria-hidden="true"
            loading={index === 0 ? 'eager' : 'lazy'}
            decoding="async"
            className={`absolute inset-0 h-full w-full object-cover transition-all duration-1000 ${
              index === heroIndex ? 'scale-100 opacity-100' : 'scale-105 opacity-0'
            }`}
          />
        ))}
        <div className="absolute inset-0 bg-gradient-to-r from-[#141f38]/90 via-[#141f38]/60 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#141f38]/40 via-transparent to-transparent" />

        <div className="relative z-10 mx-auto flex h-full max-w-7xl flex-col justify-center px-4 pt-20 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full bg-[#e7b008]/20 px-4 py-2 text-sm font-medium text-[#e7b008]">
              <HomeIcon className="h-4 w-4" />
              Realize seu sonho
            </div>

            <h1 className="font-display text-5xl font-bold leading-tight text-white md:text-6xl">
              Encontre o{' '}
              <span className="text-gradient-gold">imóvel perfeito</span>{' '}
              para você
            </h1>

            <p className="mt-6 max-w-xl text-lg text-white/80 md:text-xl">
              Descubra imóveis exclusivos com a qualidade e sofisticação que
              você merece. Nossa equipe está pronta para encontrar o lar dos
              seus sonhos.
            </p>

            <form
              onSubmit={submitSearch}
              className="glass mt-8 flex max-w-xl items-center gap-2 rounded-full p-2"
              role="search"
            >
              <MapPinIcon className="ml-2 h-5 w-5 shrink-0 text-slate-500" />
              <label htmlFor="landing-search" className="sr-only">
                Buscar por cidade, bairro ou tipo
              </label>
              <input
                id="landing-search"
                type="search"
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
                placeholder="Buscar por cidade, bairro ou tipo..."
                className="min-w-0 flex-1 bg-transparent text-slate-900 outline-none placeholder:text-slate-500"
              />
              <button
                type="submit"
                className="inline-flex shrink-0 items-center gap-2 rounded-full bg-gradient-to-r from-amber-500 to-yellow-400 px-6 py-3 text-sm font-semibold text-[#141f38] transition-opacity hover:opacity-90 sm:px-8"
              >
                <SearchIcon className="h-4 w-4" />
                Buscar
              </button>
            </form>

            <div className="mt-10 flex gap-8 md:gap-12">
              {HERO_STATS.map((stat) => (
                <div key={stat.label}>
                  <div className="font-display text-3xl font-bold text-[#e7b008]">
                    {stat.value}
                  </div>
                  <div className="text-sm text-white/60">{stat.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="absolute bottom-8 left-1/2 z-10 flex -translate-x-1/2 gap-2">
          {HERO_IMAGES.map((src, index) => (
            <button
              key={src}
              type="button"
              aria-label={`Ver foto ${index + 1} de ${HERO_IMAGES.length}`}
              aria-current={index === heroIndex}
              onClick={() => setHeroIndex(index)}
              className={`h-2 rounded-full transition-all ${
                index === heroIndex ? 'w-8 bg-[#e7b008]' : 'w-2 bg-white/50 hover:bg-white/80'
              }`}
            />
          ))}
        </div>

        <div className="absolute bottom-8 right-8 z-10 hidden flex-col items-center gap-2 text-white/60 md:flex">
          <span className="text-xs tracking-widest [writing-mode:vertical-rl]">
            Scroll
          </span>
          <ArrowRightIcon className="h-4 w-4 rotate-90" />
        </div>
      </section>

      {/* Imóveis em destaque */}
      <section id="imoveis" className="bg-[#f5f6f8] py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-12 flex flex-wrap items-end justify-between gap-6">
            <div>
              <span className="text-sm font-semibold uppercase tracking-wider text-[#e7b008]">
                Destaques
              </span>
              <h2 className="mt-2 font-display text-3xl font-bold text-[#141f38] md:text-4xl">
                Imóveis em <span className="text-gradient-gold">Destaque</span>
              </h2>
              <p className="mt-2 text-slate-500">
                Selecionamos os melhores imóveis para você. Confira nossas
                opções exclusivas.
              </p>
            </div>
            <Link
              to="/portal"
              onClick={() => setFavoritesOnly(false)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-900 transition-colors hover:border-[#e7b008] hover:text-[#141f38]"
            >
              Ver Todos
              <ArrowRightIcon className="h-4 w-4" />
            </Link>
          </div>

          {featured.isLoading ? (
            <div
              className="grid gap-6 md:grid-cols-2 lg:grid-cols-3"
              aria-label="Carregando imóveis em destaque"
            >
              {Array.from({ length: 6 }).map((_, index) => (
                <div
                  key={index}
                  className="h-[400px] animate-pulse rounded-2xl bg-slate-200"
                />
              ))}
            </div>
          ) : featured.isError ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
              <p className="font-medium text-red-800">
                Não foi possível carregar os imóveis em destaque.
              </p>
              <button
                type="button"
                onClick={() => void featured.refetch()}
                className="mt-4 rounded-lg bg-[#141f38] px-5 py-2.5 text-sm font-semibold text-white"
              >
                Tentar novamente
              </button>
            </div>
          ) : visibleCards.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-elegant">
              <HeartIcon className="mx-auto h-10 w-10 text-[#e7b008]" />
              <p className="mt-4 text-lg font-medium text-slate-900">
                {favoritesOnly
                  ? 'Você ainda não tem imóveis favoritos.'
                  : 'Nenhum imóvel em destaque no momento.'}
              </p>
              <p className="mt-1 text-sm text-slate-500">
                {favoritesOnly
                  ? 'Toque no coração de um imóvel para salvá-lo aqui.'
                  : 'Volte em breve para conferir as novidades.'}
              </p>
              <Link
                to="/portal"
                onClick={() => setFavoritesOnly(false)}
                className="mt-6 inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-amber-500 to-yellow-400 px-6 py-3 text-sm font-semibold text-[#141f38] transition-opacity hover:opacity-90"
              >
                Ver Todos os Imóveis
                <ArrowRightIcon className="h-4 w-4" />
              </Link>
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {visibleCards.map((card) => (
                <FeaturedListingCard
                  key={card.listing.id}
                  card={card}
                  isFavorite={favorites.includes(card.listing.id)}
                  onToggleFavorite={toggleFavorite}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Serviços */}
      <section id="servicos" className="bg-white py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto mb-12 max-w-2xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full bg-[#141f38]/5 px-4 py-2 text-sm font-medium text-[#141f38]">
              Serviços Profissionais
            </span>
            <h2 className="mt-4 font-display text-3xl font-bold text-[#141f38] md:text-4xl">
              Como posso te <span className="text-gradient-gold">ajudar?</span>
            </h2>
            <p className="mt-2 text-slate-500">
              Escolha o serviço que melhor atende às suas necessidades
            </p>
          </div>

          <div className="mx-auto grid max-w-5xl gap-8 md:grid-cols-2">
            {AGENCY_SERVICES.map((service) => (
              <article
                key={service.id}
                className="rounded-2xl border border-slate-200/50 bg-white p-8 shadow-elegant transition-all duration-300 hover:shadow-gold"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 text-[#141f38]">
                  {service.id === 'corretora' ? (
                    <BuildingIcon className="h-7 w-7" />
                  ) : (
                    <GavelIcon className="h-7 w-7" />
                  )}
                </div>
                <h3 className="mt-5 font-display text-xl font-bold text-[#141f38]">
                  {service.title}
                </h3>
                <p className="text-sm text-slate-500">{service.subtitle}</p>
                <p className="mt-4 text-slate-600">{service.description}</p>

                <div className="mt-6">
                  <div className="flex items-center gap-2">
                    <FileCheckIcon className="h-4 w-4 text-[#e7b008]" />
                    <span className="text-sm font-semibold text-slate-900">
                      Quando contratar:
                    </span>
                  </div>
                  <ul className="mt-3 space-y-2">
                    {service.situations.map((situation) => (
                      <li
                        key={situation}
                        className="flex items-start gap-2 text-sm text-slate-600"
                      >
                        <ArrowRightIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#e7b008]" />
                        {situation}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 flex items-center gap-2 rounded-lg bg-[#141f38]/5 p-3">
                  {service.id === 'corretora' ? (
                    <AwardIcon className="h-4 w-4 shrink-0 text-[#141f38]" />
                  ) : (
                    <ScaleIcon className="h-4 w-4 shrink-0 text-[#141f38]" />
                  )}
                  <span className="text-sm font-medium text-[#141f38]">
                    {service.registrationLabel}:
                  </span>
                  <span className="text-sm text-slate-600">
                    {service.registrationNote}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setRequestedService(service)}
                  className="mt-6 h-12 w-full rounded-lg bg-gradient-to-r from-amber-500 to-yellow-400 text-sm font-semibold text-[#141f38] transition-opacity hover:opacity-90"
                >
                  Solicitar Este Serviço
                </button>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Sobre */}
      <section id="sobre" className="bg-[#f8f9fb] py-20">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:px-8 lg:grid-cols-2">
          <div className="relative mx-auto w-full max-w-md">
            <div className="absolute -bottom-4 -right-4 h-24 w-24 rounded-2xl bg-[#e7b008]/20" />
            <div className="absolute -left-4 -top-4 h-24 w-24 rounded-2xl bg-[#141f38]/10" />
            <div className="relative flex aspect-square flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-[#141f38] to-slate-800 p-10 text-white shadow-xl">
              <img
                src={logoMarielIcone}
                alt="Mariel López – Corretora de Imóveis"
                className="w-3/4 max-w-xs object-contain"
              />
              <div className="mt-6 font-display text-2xl font-bold">Mariel López</div>
              <div className="text-xs font-medium uppercase tracking-widest text-amber-400">
                Corretora de Imóveis
              </div>
            </div>
          </div>

          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-[#e7b008]/10 px-4 py-2 text-sm font-medium text-[#a67c08]">
              Atendimento Humanizado
            </span>
            <h2 className="mt-4 font-display text-3xl font-bold text-[#141f38] md:text-4xl">
              Conheça Mariel López
            </h2>
            <p className="mt-4 italic text-slate-400">
              Apresentação em breve.
            </p>
            <div className="mt-8 grid grid-cols-2 gap-4">
              {ABOUT_VALUES.map((value) => (
                <div key={value} className="flex items-center gap-2">
                  <CheckIcon className="h-4 w-4 text-[#e7b008]" />
                  <span className="text-sm font-medium text-slate-900">{value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Chamada final */}
      <section className="relative overflow-hidden bg-[#141f38] py-20">
        <div className="absolute inset-0 opacity-[0.05]" aria-hidden="true">
          <svg className="h-full w-full">
            <defs>
              <pattern id="cta-plus" width="32" height="32" patternUnits="userSpaceOnUse">
                <path d="M16 12v8M12 16h8" stroke="white" strokeWidth="1.5" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#cta-plus)" />
          </svg>
        </div>
        <div className="relative z-10 mx-auto max-w-3xl px-4 text-center sm:px-6 lg:px-8">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-medium text-white">
            <CalendarIcon className="h-4 w-4" />
            Atendimento personalizado
          </span>
          <h2 className="mt-4 font-display text-3xl font-bold text-white md:text-4xl">
            Pronto para encontrar seu{' '}
            <span className="text-gradient-gold">novo lar?</span>
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-white/80">
            Estou pronta para ajudá-lo a encontrar o imóvel ideal. Entre em
            contato agora e agende uma visita.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-4 sm:flex-row">
            <a
              href={whatsappLink('Olá! Gostaria de mais informações sobre imóveis.')}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#25D366] px-8 py-3 font-semibold text-white transition-opacity hover:opacity-90"
            >
              <MessageIcon className="h-5 w-5" />
              Falar no WhatsApp
            </a>
            <a
              href={`tel:+55${AGENCY_PHONE_DIGITS}`}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-amber-500 to-yellow-400 px-8 py-3 font-semibold text-[#141f38] transition-opacity hover:opacity-90"
            >
              <PhoneIcon className="h-5 w-5" />
              Ligar Agora
            </a>
          </div>
        </div>
      </section>

      {/* Rodapé */}
      <footer id="contato" className="bg-[#141f38] text-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-4">
            <div>
              <div className="flex items-center gap-3">
                <img
                  src={logoMarielIcone}
                  alt="Mariel López – Corretora de Imóveis"
                  className="h-16 w-auto object-contain"
                />
                <div>
                  <div className="font-display text-lg font-bold leading-none">Mariel López</div>
                  <div className="text-xs font-medium uppercase tracking-widest text-amber-400">
                    Corretora de Imóveis
                  </div>
                </div>
              </div>
              <p className="mt-4 text-sm text-white/70">
                Transformando sonhos em endereços desde 2010. Especialista em
                imóveis de alto padrão.
              </p>
              <div className="mt-4 flex gap-2">
                <a
                  href={whatsappLink('Olá! Gostaria de mais informações sobre imóveis.')}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Falar no WhatsApp"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/70 transition-colors hover:bg-[#e7b008] hover:text-[#141f38]"
                >
                  <MessageIcon className="h-4 w-4" />
                </a>
              </div>
            </div>

            <div>
              <h3 className="mb-4 font-display text-lg font-bold">Links Rápidos</h3>
              <ul className="space-y-2">
                <li>
                  <Link
                    to="/portal"
                    className="text-sm text-white/70 transition-colors hover:text-[#e7b008]"
                  >
                    Ver Imóveis
                  </Link>
                </li>
                <li>
                  <Link
                    to="/portal?type=casa"
                    className="text-sm text-white/70 transition-colors hover:text-[#e7b008]"
                  >
                    Casas
                  </Link>
                </li>
                <li>
                  <Link
                    to="/portal?type=apartamento"
                    className="text-sm text-white/70 transition-colors hover:text-[#e7b008]"
                  >
                    Apartamentos
                  </Link>
                </li>
                <li>
                  <Link
                    to="/portal?type=comercial"
                    className="text-sm text-white/70 transition-colors hover:text-[#e7b008]"
                  >
                    Comerciais
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="mb-4 font-display text-lg font-bold">Contato</h3>
              <ul className="space-y-3 text-sm text-white/70">
                <li className="flex items-center gap-2">
                  <PhoneIcon className="h-4 w-4 shrink-0" />
                  <a href={`tel:+55${AGENCY_PHONE_DIGITS}`} className="hover:text-[#e7b008]">
                    {AGENCY_PHONE_DISPLAY}
                  </a>
                </li>
                <li className="flex items-center gap-2">
                  <MailIcon className="h-4 w-4 shrink-0" />
                  <a href={`mailto:${AGENCY_EMAIL}`} className="hover:text-[#e7b008]">
                    {AGENCY_EMAIL}
                  </a>
                </li>
                <li className="flex items-start gap-2">
                  <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0" />
                  <a
                    href="https://www.google.com/maps/search/?api=1&query=Campo+Grande,+MS"
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-[#e7b008]"
                  >
                    Campo Grande, MS
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="mb-4 font-display text-lg font-bold">
                Horário de Atendimento
              </h3>
              <p className="text-sm text-white/70">Seg-Sex: 8h-18h</p>
              <p className="text-sm text-white/70">Sáb: 8h-12h</p>
              <p className="mt-4 text-xs text-white/50">{AGENCY_HOURS}</p>
            </div>
          </div>

          <div className="mt-12 flex flex-col justify-between gap-4 border-t border-white/10 pt-8 md:flex-row md:items-center">
            <p className="text-sm text-white/60">
              © 2026 {AGENCY_NAME}. Todos os direitos reservados.
            </p>
            <div className="flex gap-6">
              <Link
                to="/privacidade"
                className="text-sm text-white/60 transition-colors hover:text-white"
              >
                Privacidade
              </Link>
              <Link
                to="/termos"
                className="text-sm text-white/60 transition-colors hover:text-white"
              >
                Termos de Uso
              </Link>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/10 pt-4 text-xs text-white/50">
            <span>Suporte Técnico</span>
            <a
              href={`tel:+55${SUPPORT_PHONE_DIGITS}`}
              className="hover:text-white"
            >
              {SUPPORT_PHONE_DISPLAY}
            </a>
            <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-white">
              {SUPPORT_EMAIL}
            </a>
            <a
              href={SUPPORT_WEBSITE}
              target="_blank"
              rel="noreferrer"
              className="hover:text-white"
            >
              vscodex.com.br
            </a>
            <span>© 2026 {SUPPORT_COMPANY}</span>
          </div>
        </div>
      </footer>

      <ServiceRequestDialog
        service={requestedService}
        open={requestedService !== null}
        onClose={() => setRequestedService(null)}
      />
    </div>
  );
}
