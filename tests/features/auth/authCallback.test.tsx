import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { AuthCallbackPage } from '@/features/auth/pages/AuthCallbackPage';

const { mockExchange, mockResend, mockCurrentUser } = vi.hoisted(() => ({
  mockExchange: vi.fn(),
  mockResend: vi.fn(),
  mockCurrentUser: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      exchangeCodeForSession: mockExchange,
      resend: mockResend,
    },
  },
  requireSupabase: () => ({
    auth: {
      exchangeCodeForSession: mockExchange,
      resend: mockResend,
    },
  }),
  isSupabaseConfigured: true,
}));

vi.mock('@/hooks/useCurrentUser', () => ({
  useCurrentUser: () => mockCurrentUser(),
}));

function renderCallback(initialEntry: string) {
  const router = createMemoryRouter(
    [
      { path: '/auth/callback', element: <AuthCallbackPage /> },
      { path: '/login', element: <p>Página de inicio de sesión</p> },
      { path: '/panel', element: <p>Panel</p> },
    ],
    { initialEntries: [initialEntry] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe('AuthCallbackPage (confirmación de registro por correo)', () => {
  beforeEach(() => {
    mockExchange.mockClear();
    mockResend.mockClear();
    mockCurrentUser.mockClear();
    mockCurrentUser.mockReturnValue({ isAuthenticated: false, isLoading: false });
    mockExchange.mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null });
    mockResend.mockResolvedValue({ data: {}, error: null });
  });

  it('con ?code= canjea el código PKCE en vez de quedarse esperando', async () => {
    renderCallback('/auth/callback?code=codigo-pkce-123');

    await waitFor(() => {
      expect(mockExchange).toHaveBeenCalledWith('codigo-pkce-123');
    });
  });

  it('si el canje falla por el verificador, explica que hay que abrir el enlace en el mismo navegador del registro', async () => {
    mockExchange.mockResolvedValue({
      data: { session: null },
      error: { message: 'code verifier not found' },
    });
    renderCallback('/auth/callback?code=codigo-pkce-123');

    expect(
      await screen.findByText(/otro navegador o dispositivo distinto al del registro/i),
    ).toBeInTheDocument();
  });

  it('con ?error= muestra el motivo sin intentar canjear nada', async () => {
    renderCallback('/auth/callback?error=access_denied&error_description=Email+link+is+invalid+or+has+expired');

    expect(await screen.findByText(/caducó/i)).toBeInTheDocument();
    expect(mockExchange).not.toHaveBeenCalled();
  });

  it('cuando el enlace falla, el reenvío pide un enlace nuevo con el correo', async () => {
    mockExchange.mockResolvedValue({
      data: { session: null },
      error: { message: 'code verifier not found' },
    });
    const user = userEvent.setup();
    renderCallback('/auth/callback?code=codigo-pkce-123');

    await user.type(
      await screen.findByPlaceholderText('tu@correo.com'),
      'victor@ejemplo.com',
    );
    await user.click(screen.getByRole('button', { name: /Enviar un enlace nuevo/i }));

    await waitFor(() => {
      expect(mockResend).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'signup', email: 'victor@ejemplo.com' }),
      );
    });
    expect(await screen.findByText(/Te enviamos un enlace nuevo/i)).toBeInTheDocument();
  });
});
