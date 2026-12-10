import { useCallback, useState } from 'react';

const FAVORITES_KEY = 'corretora-mariel-lopez:favoritos';

function readFavorites(): string[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is string => typeof value === 'string');
  } catch {
    return [];
  }
}

/**
 * Favoritos del visitante (Etapa 17): la persona guarda inmuebles
 * para verlos después, solo en su propio navegador.
 *
 * Es una preferencia de interfaz efímera, no un dato de negocio: nunca
 * se guarda en la base de datos ni se comparte con nadie. Por eso vive
 * en localStorage, como permite la arquitectura (§3, principio 2). Sin
 * localStorage disponible, los favoritos solo viven en esta sesión.
 */
export function useFavorites() {
  const [favorites, setFavorites] = useState<string[]>(readFavorites);

  const toggleFavorite = useCallback(
    (listingId: string) => {
      const next = favorites.includes(listingId)
        ? favorites.filter((id) => id !== listingId)
        : [...favorites, listingId];
      setFavorites(next);
      try {
        window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {
        // Intencionado: sin almacenamiento local, los favoritos solo
        // viven en esta sesión.
      }
    },
    [favorites],
  );

  return { favorites, toggleFavorite };
}
