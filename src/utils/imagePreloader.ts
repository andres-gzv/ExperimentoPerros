import { ImageItemConfig } from '../types';

// Conjunto para evitar recargar URLs que ya fueron solicitadas
const preloadedUrls = new Set<string>();

/**
 * Precarga una URL de imagen en la caché del navegador
 */
export function preloadImageUrl(url: string): Promise<void> {
  if (!url || preloadedUrls.has(url)) {
    return Promise.resolve();
  }

  preloadedUrls.add(url);

  return new Promise((resolve) => {
    const img = new Image();
    img.src = url;
    img.onload = () => resolve();
    img.onerror = () => {
      // Si falla y es una referencia jpg/png, intentar la extensión contraria
      if (url.includes('/referencias/')) {
        const altUrl = url.endsWith('.jpg')
          ? url.replace(/\.jpg$/, '.png')
          : url.endsWith('.png')
          ? url.replace(/\.png$/, '.jpg')
          : null;

        if (altUrl && !preloadedUrls.has(altUrl)) {
          preloadedUrls.add(altUrl);
          const altImg = new Image();
          altImg.src = altUrl;
          altImg.onload = () => resolve();
          altImg.onerror = () => resolve();
          return;
        }
      }
      resolve();
    };
  });
}

/**
 * Precarga todos los recursos gráficos de un ítem (original, mapa si aplica, y referencia)
 */
export function preloadItemImages(item: ImageItemConfig, hasMap: boolean): void {
  if (!item) return;

  preloadImageUrl(item.imageUrl);
  preloadImageUrl(item.refUrl);

  if (hasMap && item.mapUrl) {
    preloadImageUrl(item.mapUrl);
  }
}

/**
 * Precarga un lote de ítems consecutivos a partir de un índice dado.
 * Ideal para mantener un buffer de 2 o 3 corridas preparadas en memoria.
 */
export function preloadUpcomingItems(
  items: ImageItemConfig[],
  startIndex: number,
  lookaheadCount: number = 3,
  hasMap: boolean = true
): void {
  if (!items || items.length === 0) return;

  const start = Math.max(0, startIndex);
  const end = Math.min(items.length, start + lookaheadCount);

  for (let i = start; i < end; i++) {
    preloadItemImages(items[i], hasMap);
  }
}
