import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { lazyPage } from './lazyPage';

describe('lazyPage (Complemento §29)', () => {
  it('mostra o fallback leve e depois a página carregada', async () => {
    const Page = lazyPage(
      async () => ({ DemoPage: () => <p>Página demo</p> }),
      'DemoPage',
    );
    render(<Page />);
    expect(screen.getByRole('status')).toHaveTextContent('Carregando…');
    expect(await screen.findByText('Página demo')).toBeInTheDocument();
  });
});
