import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RequireRole } from './RequireRole';
import type { CurrentUser } from '@/hooks/useCurrentUser';

vi.mock('@/hooks/useCurrentUser', () => ({
  useCurrentUser: vi.fn(),
}));

import { useCurrentUser } from '@/hooks/useCurrentUser';

const mockedUseCurrentUser = vi.mocked(useCurrentUser);

function mockUser(overrides: Partial<CurrentUser> = {}): CurrentUser {
  return {
    user: null,
    session: null,
    profile: null,
    roleNames: [],
    roles: [],
    isLoading: false,
    isAuthenticated: true,
    needsOnboarding: false,
    ...overrides,
  };
}

describe('RequireRole', () => {
  it('muestra el contenido cuando el usuario tiene el rol exigido', () => {
    mockedUseCurrentUser.mockReturnValue(mockUser({ roleNames: ['administrador'] }));
    render(
      <RequireRole roles={['admin']}>
        <p>Contenido protegido</p>
      </RequireRole>,
    );
    expect(screen.getByText('Contenido protegido')).toBeInTheDocument();
  });

  it('muestra el contenido cuando el usuario tiene uno de los roles exigidos', () => {
    mockedUseCurrentUser.mockReturnValue(mockUser({ roleNames: ['financiero'] }));
    render(
      <RequireRole roles={['admin', 'financial']}>
        <p>Contenido protegido</p>
      </RequireRole>,
    );
    expect(screen.getByText('Contenido protegido')).toBeInTheDocument();
  });

  it('niega el acceso cuando el usuario no tiene ninguno de los roles', () => {
    mockedUseCurrentUser.mockReturnValue(mockUser({ roleNames: ['corredor'] }));
    render(
      <RequireRole roles={['admin']}>
        <p>Contenido protegido</p>
      </RequireRole>,
    );
    expect(screen.queryByText('Contenido protegido')).not.toBeInTheDocument();
    expect(screen.getByText('Acceso denegado')).toBeInTheDocument();
  });

  it('muestra un cargando mientras se resuelven los roles', () => {
    mockedUseCurrentUser.mockReturnValue(mockUser({ isLoading: true }));
    render(
      <RequireRole roles={['admin']}>
        <p>Contenido protegido</p>
      </RequireRole>,
    );
    expect(screen.getByText('Cargando…')).toBeInTheDocument();
  });
});
