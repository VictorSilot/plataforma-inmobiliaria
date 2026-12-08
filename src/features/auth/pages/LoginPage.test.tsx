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
    throw new Error('Supabase no configurado');
  }),
}));

vi.mock('../services/auth', () => ({
  signInWithPassword: (...args: unknown[]) => mockSignInWithPassword(...args),
}));

describe('LoginPage', () => {
  beforeEach(() => {
    mockSignInWithPassword.mockClear();
  });

  it('inicia sesión con correo y contraseña válidos', async () => {
    const user = userEvent.setup();
    mockSignInWithPassword.mockResolvedValue(undefined);

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText('Correo electrónico'), 'ana@example.com');
    await user.type(screen.getByLabelText('Contraseña'), 'secreta123');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(mockSignInWithPassword).toHaveBeenCalledWith('ana@example.com', 'secreta123');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('muestra el error cuando las credenciales son incorrectas', async () => {
    const user = userEvent.setup();
    mockSignInWithPassword.mockRejectedValue(new Error('Correo o contraseña incorrectos.'));

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText('Correo electrónico'), 'ana@example.com');
    await user.type(screen.getByLabelText('Contraseña'), 'incorrecta');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Correo o contraseña incorrectos.');
  });

  it('valida el formato del correo antes de enviar', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText('Correo electrónico'), 'no-es-un-correo');
    await user.type(screen.getByLabelText('Contraseña'), 'secreta123');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('Introduce un correo válido.')).toBeInTheDocument();
    expect(mockSignInWithPassword).not.toHaveBeenCalled();
  });
});
