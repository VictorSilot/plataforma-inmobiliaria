import { useQuery } from '@tanstack/react-query';
import { getPublicPhotoUrl } from '../services/publicPortal';

/**
 * Foto pública del portal: resuelve la URL firmada y muestra un
 * marcador cuando el archivo aún no está en Storage (ruta
 * `pendiente/...`) o la URL no se puede obtener. Nunca inventa una
 * imagen.
 */
export function PublicPhoto({
  storagePath,
  alt,
  className,
}: {
  storagePath: string | null;
  alt: string;
  className?: string;
}) {
  const photoQuery = useQuery({
    queryKey: ['portal-public', 'photo', storagePath],
    queryFn: () => getPublicPhotoUrl(storagePath),
    enabled: Boolean(storagePath),
    staleTime: 30 * 60 * 1000,
  });

  if (!storagePath || photoQuery.data === null) {
    return (
      <div
        className={`flex items-center justify-center bg-slate-100 text-sm text-slate-400 ${className ?? ''}`}
      >
        Foto pendiente
      </div>
    );
  }
  if (photoQuery.isLoading || !photoQuery.data) {
    return <div className={`animate-pulse bg-slate-100 ${className ?? ''}`} />;
  }
  return <img src={photoQuery.data} alt={alt} className={className} loading="lazy" />;
}
