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
 * Favoritos do visitante (Etapa 17): a pessoa salva imóveis
 * para vê-los depois, apenas em seu próprio navegador.
 *
 * É uma preferência de interface efêmera, não um dado de negócio: nunca
 * é salva no banco de dados nem compartilhada com ninguém. Por isso vive
 * no localStorage, como permite a arquitetura (§3, princípio 2). Sem
 * localStorage disponível, os favoritos vivem apenas nesta sessão.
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
        // Intencional: sem armazenamento local, os favoritos vivem apenas
        // nesta sessão.
      }
    },
    [favorites],
  );

  return { favorites, toggleFavorite };
}
