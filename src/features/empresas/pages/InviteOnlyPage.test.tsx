import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { InviteOnlyPage } from './InviteOnlyPage';

const mockRedeem = vi.fn();

vi.mock('../services/invitations', () => ({
  redeemCompanyInvite: (...args: unknown[]) => mockRedeem(...args),
}));

vi.mock('@/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ user: { user_metadata: { full_name: 'Ana' } } }),
}));

describe('InviteOnlyPage (Complemento §28: uma só imobiliária)', () => {
  beforeEach(() => {
    mockRedeem.mockReset();
  });

  it('explica que o acesso é só por convite e NÃO oferece criar empresa', () => {
    render(
      <MemoryRouter>
        <InviteOnlyPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Acesso somente por convite' })).toBeInTheDocument();
    expect(screen.getByText(/somente por convite do administrador/)).toBeInTheDocument();
    expect(screen.getByText(/Não é possível criar uma nova empresa/)).toBeInTheDocument();
    // Nenhum formulário/botão de criação de empresa.
    expect(screen.queryByLabelText(/Razão social/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /criar empresa/i })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Código de convite/)).toBeInTheDocument();
  });

  it('resgata o código de convite informado', async () => {
    const user = userEvent.setup();
    mockRedeem.mockResolvedValue(undefined);
    render(
      <MemoryRouter>
        <InviteOnlyPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Código de convite/), 'ABCD-EFGH-IJKL');
    await user.click(screen.getByRole('button', { name: 'Entrar na empresa' }));

    expect(mockRedeem).toHaveBeenCalledWith('ABCD-EFGH-IJKL');
  });

  it('mostra o erro quando o código é inválido', async () => {
    const user = userEvent.setup();
    mockRedeem.mockRejectedValue(new Error('Código de convite inválido.'));
    render(
      <MemoryRouter>
        <InviteOnlyPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Código de convite/), 'XXXX-XXXX-XXXX');
    await user.click(screen.getByRole('button', { name: 'Entrar na empresa' }));

    expect(await screen.findByText('Código de convite inválido.')).toBeInTheDocument();
  });
});
