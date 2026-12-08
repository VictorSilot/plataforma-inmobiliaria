import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useCurrentCompany } from './useCurrentCompany';
import type { CurrentUser } from './useCurrentUser';

const mockFrom = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => mockFrom(table),
  },
}));

vi.mock('./useCurrentUser', () => ({
  useCurrentUser: vi.fn(),
}));

import { useCurrentUser } from './useCurrentUser';

const mockedUseCurrentUser = vi.mocked(useCurrentUser);

function mockCurrentUser(profile: CurrentUser['profile']): void {
  mockedUseCurrentUser.mockReturnValue({
    user: { id: 'user-1' } as CurrentUser['user'],
    session: null,
    profile,
    roleNames: ['administrador'],
    roles: [],
    isLoading: false,
    isAuthenticated: true,
    needsOnboarding: profile === null,
  });
}

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

describe('useCurrentCompany', () => {
  it('devuelve la empresa del perfil del usuario', async () => {
    mockCurrentUser({
      id: 'user-1',
      company_id: 'comp-1',
      full_name: 'Ana Administradora',
      email: 'ana@example.com',
      phone: null,
      avatar_storage_path: null,
      job_title: null,
      preferences: {},
      status: 'active',
      last_login_at: null,
      created_at: '2026-12-08T00:00:00Z',
      updated_at: '2026-12-08T00:00:00Z',
    });
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { id: 'comp-1', legal_name: 'Inmobiliaria Demo LTDA', email: 'demo@example.com' },
            error: null,
          }),
        }),
      }),
    });

    const { result } = renderHook(() => useCurrentCompany(), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.companyId).toBe('comp-1');
    expect(result.current.company?.legal_name).toBe('Inmobiliaria Demo LTDA');
    expect(mockFrom).toHaveBeenCalledWith('companies');
  });

  it('devuelve null cuando el usuario todavía no tiene empresa (cambio de empresa pendiente)', async () => {
    mockCurrentUser(null);

    const { result } = renderHook(() => useCurrentCompany(), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.company).toBeNull();
    expect(result.current.companyId).toBeNull();
    expect(mockFrom).not.toHaveBeenCalled();
  });
});
