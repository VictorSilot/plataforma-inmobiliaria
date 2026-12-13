import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { LoginPage } from './LoginPage';

const mockSignInWithPassword = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: null,
  isSupabaseConfigured: false,
  requireSupabase: vi.fn(() => {
    throw new Error('Supabase não configurado');
  }),
}));

vi.mock('../services/auth', () => ({
  signInWithPassword: (...args: unknown[]) => mockSignInWithPassword(...args),
}));

describe('LoginPage', () => {
  beforeEach(() => {
    mockSignInWithPassword.mockClear();
  });

  it('entra com e-mail e senha válidos', async () => {
    const user = userEvent.setup();
    mockSignInWithPassword.mockResolvedValue(undefined);

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText('E-mail'), 'ana@example.com');
    await user.type(screen.getByLabelText('Senha'), 'secreta123');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(mockSignInWithPassword).toHaveBeenCalledWith('ana@example.com', 'secreta123');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('mostra o erro quando as credenciais estão incorretas', async () => {
    const user = userEvent.setup();
    mockSignInWithPassword.mockRejectedValue(new Error('E-mail ou senha incorretos.'));

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText('E-mail'), 'ana@example.com');
    await user.type(screen.getByLabelText('Senha'), 'incorreta');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.');
  });

  it('valida o formato do e-mail antes de enviar', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText('E-mail'), 'nao-e-um-email');
    await user.type(screen.getByLabelText('Senha'), 'secreta123');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('Informe um e-mail válido.')).toBeInTheDocument();
    expect(mockSignInWithPassword).not.toHaveBeenCalled();
  });
});
