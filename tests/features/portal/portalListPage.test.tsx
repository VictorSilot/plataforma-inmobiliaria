import { describe, expect, it } from 'vitest';
import { portalFiltersFromSearchParams } from '@/features/portal/pages/PortalListPage';

/**
 * Filtros desde la URL del portal (Etapa 17): el pie de la página
 * principal usa palabras en portugués (/portal?type=casa|apartamento|
 * comercial), las mismas que el pie del sitio de referencia.
 */
describe('portalFiltersFromSearchParams', () => {
  it('acepta palabras en portugués para el tipo', () => {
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

  it('sigue aceptando los valores de enum en inglés', () => {
    expect(
      portalFiltersFromSearchParams(new URLSearchParams('type=house')),
    ).toEqual({ type: 'house' });
    expect(
      portalFiltersFromSearchParams(new URLSearchParams('type=rural')),
    ).toEqual({ type: 'rural' });
  });

  it('ignora valores de tipo desconocidos y combina con la búsqueda', () => {
    expect(
      portalFiltersFromSearchParams(new URLSearchParams('type=castillo')),
    ).toEqual({});
    expect(
      portalFiltersFromSearchParams(new URLSearchParams('q=Centro&type=casa')),
    ).toEqual({ text: 'Centro', type: 'house' });
  });
});
