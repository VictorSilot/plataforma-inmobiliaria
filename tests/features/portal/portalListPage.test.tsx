import { describe, expect, it } from 'vitest';
import { portalFiltersFromSearchParams } from '@/features/portal/pages/PortalListPage';

/**
 * Filtros a partir da URL do portal (Etapa 17): o rodapé da página
 * inicial usa palavras em português (/portal?type=casa|apartamento|
 * comercial), as mesmas do rodapé do site de referência.
 */
describe('portalFiltersFromSearchParams', () => {
  it('aceita palavras em português para o tipo', () => {
    expect(
      portalFiltersFromSearchParams(new URLSearchParams('type=casa')),
    ).toEqual({ type: 'house' });
    expect(
      portalFiltersFromSearchParams(new URLSearchParams('type=apartamento')),
    ).toEqual({ type: 'apartment' });
    expect(
      portalFiltersFromSearchParams(new URLSearchParams('type=comercial')),
    ).toEqual({ type: 'commercial' });
    expect(
      portalFiltersFromSearchParams(new URLSearchParams('type=terreno')),
    ).toEqual({ type: 'land' });
    expect(
      portalFiltersFromSearchParams(new URLSearchParams('type=estúdio')),
    ).toEqual({ type: 'studio' });
  });

  it('continua aceitando os valores de enum em inglês', () => {
    expect(
      portalFiltersFromSearchParams(new URLSearchParams('type=house')),
    ).toEqual({ type: 'house' });
    expect(
      portalFiltersFromSearchParams(new URLSearchParams('type=rural')),
    ).toEqual({ type: 'rural' });
  });

  it('ignora valores de tipo desconhecidos e combina com a busca', () => {
    expect(
      portalFiltersFromSearchParams(new URLSearchParams('type=castelo')),
    ).toEqual({});
    expect(
      portalFiltersFromSearchParams(new URLSearchParams('q=Centro&type=casa')),
    ).toEqual({ text: 'Centro', type: 'house' });
  });
});
