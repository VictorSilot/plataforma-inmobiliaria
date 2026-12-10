import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import { LandingPage } from '@/features/landing/pages/LandingPage';
import { appRoutes } from '@/routes';
import type { PublicListingCard } from '@/features/portal/types';

const { mockListPublicListings, mockGetPublicPhotoUrl } = vi.hoisted(() => ({
  mockListPublicListings: vi.fn(),
  mockGetPublicPhotoUrl: vi.fn(),
}));

vi.mock('@/features/portal/services/publicPortal', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/features/portal/services/publicPortal')>();
  return {
    ...actual,
    listPublicListings: mockListPublicListings,
    getPublicPhotoUrl: mockGetPublicPhotoUrl,
  };
});

const COMPANY_ID = '11111111-1111-1111-1111-111111111111';

function fixtureCard(overrides: Partial<PublicListingCard> = {}): PublicListingCard {
  return {
    listing: {
      id: 'listing-1',
      company_id: COMPANY_ID,
      property_id: 'prop-1',
      status: 'published',
      is_featured: true,
      priority: 1,
      public_title: 'Casa de prueba en Centro',
      public_description: null,
      seo_data: {},
      published_at: '2026-12-09T10:00:00Z',
      created_at: '2026-12-09T10:00:00Z',
      updated_at: '2026-12-09T10:00:00Z',
    },
    property: {
      id: 'prop-1',
      code: 'CAS-0001',
      title: 'Casa de prueba en Centro',
      description: null,
      type: 'house',
      purpose: 'sale',
      status: 'available',
      condition: 'good',
      address_neighborhood: 'Centro',
      address_city: 'Campo Grande',
      address_state: 'MS',
      total_area_m2: 120,
      built_area_m2: 100,
      bedrooms: 3,
      suites: 1,
      bathrooms: 2,
      garages: 1,
      features: {},
      sale_price: 650000,
      rent_price: null,
      condo_fee: null,
    },
    coverPhotoPath: null,
    ...overrides,
  };
}

function createTestQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function PortalStub() {
  const location = useLocation();
  return <p>Portal: {location.search}</p>;
}

describe('LandingPage (página principal pública)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockListPublicListings.mockClear();
    mockGetPublicPhotoUrl.mockClear();
    mockListPublicListings.mockResolvedValue([]);
    mockGetPublicPhotoUrl.mockResolvedValue('https://example.com/foto.jpg');
  });

  it('renderiza en / sin sesión: héroe, secciones y estado vacío sin inmuebles inventados', async () => {
    const router = createMemoryRouter(appRoutes, { initialEntries: ['/'] });
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    // Es la web pública, no el inicio de sesión del panel.
    expect(
      await screen.findByRole('heading', { name: /Encontre o imóvel perfeito para você/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Iniciar sesión')).not.toBeInTheDocument();

    // Botón de acceso al panel y estado vacío honesto.
    expect(screen.getByRole('link', { name: 'Administrador' })).toHaveAttribute('href', '/login');
    expect(await screen.findByText('Nenhum imóvel em destaque no momento.')).toBeInTheDocument();

    // Secciones del sitio de referencia.
    expect(screen.getByRole('heading', { name: /Como posso te ajudar/ })).toBeInTheDocument();
    expect(screen.getByText('Corretora Pública')).toBeInTheDocument();
    expect(screen.getByText('Perita Judicial Imobiliária')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /Pronto para encontrar seu novo lar/ }),
    ).toBeInTheDocument();
    expect(screen.getByText('(67) 99204-0452')).toBeInTheDocument();

    // Sección «Conheça Mariel López»: sin biografía inventada.
    expect(
      screen.getByRole('heading', { name: 'Conheça Mariel López' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Apresentação em breve.')).toBeInTheDocument();
    expect(screen.getByText('Transparência')).toBeInTheDocument();
  });

  it('muestra los anuncios publicados y enlaza cada tarjeta a su ficha', async () => {
    mockListPublicListings.mockResolvedValue([fixtureCard()]);
    const router = createMemoryRouter(appRoutes, { initialEntries: ['/'] });
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Casa de prueba en Centro')).toBeInTheDocument();
    // Precio como en la tarjeta del sitio de referencia: sin decimales.
    expect(screen.getByText('R$ 650.000')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Casa de prueba en Centro/ })).toHaveAttribute(
      'href',
      '/portal/listing-1',
    );
    expect(screen.getByRole('link', { name: 'Ver Todos' })).toHaveAttribute('href', '/portal');
    expect(screen.queryByText('Nenhum imóvel em destaque no momento.')).not.toBeInTheDocument();
  });

  it('la búsqueda navega a /portal con la consulta', async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [
        { path: '/', element: <LandingPage /> },
        { path: '/portal', element: <PortalStub /> },
      ],
      { initialEntries: ['/'] },
    );
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    await user.type(
      screen.getByPlaceholderText('Buscar por cidade, bairro ou tipo...'),
      'Centro',
    );
    await user.click(screen.getByRole('button', { name: 'Buscar' }));

    expect(await screen.findByText('Portal: ?q=Centro')).toBeInTheDocument();
  });

  it('los favoritos solo viven en el navegador y se filtran desde el menú', async () => {
    const user = userEvent.setup();
    mockListPublicListings.mockResolvedValue([fixtureCard()]);
    const router = createMemoryRouter(
      [
        { path: '/', element: <LandingPage /> },
        { path: '/portal', element: <PortalStub /> },
      ],
      { initialEntries: ['/'] },
    );
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Casa de prueba en Centro')).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /Adicionar .* aos favoritos/ }),
    );
    expect(window.localStorage.getItem('corretora-mariel-lopez:favoritos')).toContain(
      'listing-1',
    );

    await user.click(screen.getByRole('link', { name: 'Favoritos' }));
    expect(screen.getByText('Casa de prueba en Centro')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Remover .* dos favoritos/ }));
    expect(
      await screen.findByText('Você ainda não tem imóveis favoritos.'),
    ).toBeInTheDocument();
  });

  it('el diálogo de solicitud de servicio abre WhatsApp con los datos', async () => {
    const user = userEvent.setup();
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const router = createMemoryRouter(
      [
        { path: '/', element: <LandingPage /> },
        { path: '/portal', element: <PortalStub /> },
      ],
      { initialEntries: ['/'] },
    );
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    await user.click(
      screen.getAllByRole('button', { name: 'Solicitar Este Serviço' })[0],
    );
    expect(
      await screen.findByRole('heading', { name: 'Solicitar Corretora Pública' }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Nome completo/), 'Maria Silva');
    await user.type(screen.getByLabelText(/Email/), 'maria@example.com');
    await user.type(screen.getByLabelText('WhatsApp *'), '(67) 99999-9999');
    await user.click(screen.getByRole('button', { name: 'Enviar via WhatsApp' }));

    expect(openSpy).toHaveBeenCalledTimes(1);
    const url = String(openSpy.mock.calls[0]?.[0] ?? '');
    expect(url).toContain('https://wa.me/5567992040452?text=');
    expect(decodeURIComponent(url)).toContain('Maria Silva');
    expect(decodeURIComponent(url)).toContain('Corretora Pública');
    openSpy.mockRestore();
  });

  it('las páginas legales mínimas renderizan sin sesión', async () => {
    const router = createMemoryRouter(appRoutes, { initialEntries: ['/privacidade'] });
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Privacidade' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Voltar à página inicial/ })).toHaveAttribute(
      'href',
      '/',
    );
  });
});
