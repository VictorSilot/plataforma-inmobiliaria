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
      { path: '/login', element: <p>Página de entrada</p> },
      { path: '/panel', element: <p>Painel</p> },
    ],
    { initialEntries: [initialEntry] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe('AuthCallbackPage (confirmação de cadastro por e-mail)', () => {
  beforeEach(() => {
    mockExchange.mockClear();
    mockResend.mockClear();
    mockCurrentUser.mockClear();
    mockCurrentUser.mockReturnValue({ isAuthenticated: false, isLoading: false });
    mockExchange.mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null });
    mockResend.mockResolvedValue({ data: {}, error: null });
  });

  it('com ?code= troca o código PKCE em vez de ficar aguardando', async () => {
    renderCallback('/auth/callback?code=codigo-pkce-123');

    await waitFor(() => {
      expect(mockExchange).toHaveBeenCalledWith('codigo-pkce-123');
    });
  });

  it('se a troca falhar pelo verificador, explica que é preciso abrir o link no mesmo navegador do cadastro', async () => {
    mockExchange.mockResolvedValue({
      data: { session: null },
      error: { message: 'code verifier not found' },
    });
    renderCallback('/auth/callback?code=codigo-pkce-123');

    expect(
      await screen.findByText(/outro navegador ou dispositivo, diferente do cadastro/i),
    ).toBeInTheDocument();
  });

  it('com ?error= mostra o motivo sem tentar trocar nada', async () => {
    renderCallback('/auth/callback?error=access_denied&error_description=Email+link+is+invalid+or+has+expired');

    expect(await screen.findByText(/expirou/i)).toBeInTheDocument();
    expect(mockExchange).not.toHaveBeenCalled();
  });

  it('quando o link falha, o reenvio pede um novo link com o e-mail', async () => {
    mockExchange.mockResolvedValue({
      data: { session: null },
      error: { message: 'code verifier not found' },
    });
    const user = userEvent.setup();
    renderCallback('/auth/callback?code=codigo-pkce-123');

    await user.type(
      await screen.findByPlaceholderText('seu@email.com'),
      'victor@exemplo.com',
    );
    await user.click(screen.getByRole('button', { name: /Enviar um novo link/i }));

    await waitFor(() => {
      expect(mockResend).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'signup', email: 'victor@exemplo.com' }),
      );
    });
    expect(await screen.findByText(/Enviamos um novo link/i)).toBeInTheDocument();
  });
});
