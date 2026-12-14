import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Badge, Button, Card, CardBody } from '@/components/ui';
import { errorMessage } from '@/lib/utils';
import type { PropertyMedia } from '../types';
import {
  deletePhoto,
  getPhotoSignedUrl,
  isPendingPhoto,
  listPropertyMedia,
  setCoverPhoto,
  uploadPhoto,
} from '../services/photos';

interface PhotoGalleryProps {
  companyId: string;
  propertyId: string;
  canEdit: boolean;
}

/**
 * Galeria de fotos do imóvel.
 *
 * As fotos são enviadas ao Supabase Storage (bucket `property-photos`) e
 * exibidas com URL assinada. Se o Storage não estiver disponível, o metadado
 * fica salvo com o caminho `pendiente/...` e a foto é exibida como
 * pendente de envio (ver services/photos.ts).
 */
export function PhotoGallery({ companyId, propertyId, canEdit }: PhotoGalleryProps) {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});

  const mediaQuery = useQuery({
    queryKey: ['properties', companyId, propertyId, 'media'],
    queryFn: () => listPropertyMedia(companyId, propertyId),
  });
  const media = mediaQuery.data ?? [];

  // Carrega as URLs assinadas das fotos já enviadas.
  useEffect(() => {
    let cancelled = false;
    async function loadUrls() {
      const entries: Record<string, string> = {};
      for (const item of media) {
        if (isPendingPhoto(item)) continue;
        try {
          const url = await getPhotoSignedUrl(item);
          if (url) entries[item.id] = url;
        } catch {
          // Sem URL: a foto é exibida com seu nome (sem miniatura).
        }
      }
      if (!cancelled) setUrls(entries);
    }
    void loadUrls();
    return () => {
      cancelled = true;
    };
  }, [media]);

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ['properties', companyId, propertyId, 'media'] });
  }

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const result = await uploadPhoto(companyId, propertyId, file, {
        sortOrder: media.length,
      });
      return result;
    },
    onSuccess: (result) => {
      setMessage(
        result.uploaded
          ? { type: 'success', text: 'Foto enviada com sucesso.' }
          : {
              type: 'error',
              text: 'Não foi possível enviar a foto ao Storage (projeto do Supabase não configurado ou sem bucket). O registro ficou salvo como pendente: envie a foto novamente quando o Storage estiver disponível.',
            },
      );
      refresh();
    },
    onError: (error) => setMessage({ type: 'error', text: errorMessage(error) }),
  });

  const coverMutation = useMutation({
    mutationFn: (mediaId: string) => setCoverPhoto(companyId, propertyId, mediaId),
    onSuccess: refresh,
    onError: (error) => setMessage({ type: 'error', text: errorMessage(error) }),
  });

  const deleteMutation = useMutation({
    mutationFn: (item: PropertyMedia) => deletePhoto(companyId, item),
    onSuccess: refresh,
    onError: (error) => setMessage({ type: 'error', text: errorMessage(error) }),
  });

  return (
    <div className="space-y-3">
      {message && (
        <Alert variant={message.type === 'success' ? 'success' : 'error'}>{message.text}</Alert>
      )}

      {mediaQuery.isLoading ? (
        <p className="text-sm text-slate-500">Carregando fotos…</p>
      ) : media.length === 0 ? (
        <p className="text-sm text-slate-500">Este imóvel ainda não tem fotos.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {media.map((item) => (
            <Card key={item.id}>
              <CardBody className="space-y-2">
                {isPendingPhoto(item) ? (
                  <div className="flex h-32 items-center justify-center rounded-lg bg-amber-50 text-center text-xs text-amber-800">
                    Foto pendente de envio
                    <br />
                    {item.file_name ?? ''}
                  </div>
                ) : urls[item.id] ? (
                  <img
                    src={urls[item.id]}
                    alt={item.caption ?? item.file_name ?? 'Foto do imóvel'}
                    className="h-32 w-full rounded-lg object-cover"
                    loading="lazy"
                    decoding="async"
                  />
                ) : (
                  <div className="flex h-32 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-500">
                    {item.file_name ?? 'Foto'}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {item.is_cover && <Badge variant="success">Capa</Badge>}
                  {item.caption && <span className="text-xs text-slate-600">{item.caption}</span>}
                </div>
                {canEdit && (
                  <div className="flex flex-wrap gap-2">
                    {!item.is_cover && (
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={coverMutation.isPending}
                        onClick={() => coverMutation.mutate(item.id)}
                      >
                        Capa
                      </Button>
                    )}
                    <Button
                      variant="danger"
                      size="sm"
                      loading={deleteMutation.isPending}
                      onClick={() => deleteMutation.mutate(item)}
                    >
                      Excluir
                    </Button>
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {canEdit && (
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700">Adicionar foto</span>
          <input
            type="file"
            accept="image/*"
            disabled={uploadMutation.isPending}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) uploadMutation.mutate(file);
              event.target.value = '';
            }}
            className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-700 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-emerald-800"
          />
          <span className="mt-1 block text-xs text-slate-500">
            A foto é enviada ao Supabase Storage. Sem projeto do Supabase configurado, o registro
            fica salvo como pendente.
          </span>
        </label>
      )}
    </div>
  );
}
