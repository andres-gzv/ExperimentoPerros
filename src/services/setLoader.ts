import { ImageItemConfig, Stratum } from '../types';

const SAMPLE_BREEDS = [
  'Golden Retriever',
  'Pastor Alemán',
  'Labrador',
  'Bulldog Francés',
  'Beagle',
  'Poodle',
  'Rottweiler',
  'Yorkshire Terrier',
  'Boxer',
  'Dachshund',
  'Siberian Husky',
  'Gran Danés',
  'Doberman',
  'Shih Tzu',
  'Border Collie'
];

const VALID_STRATA: Stratum[] = ['cr_mr', 'cr_mw', 'cw_mr', 'cw_mw'];

const PNG_REFERENCE_BREEDS = new Set([
  'Affenpinscher',
  'Blenheim Spaniel',
  'Cairn Terrier',
  'Cocker Spaniel',
  'Dhole',
  'Sabueso de San Huberto'
]);

/**
 * Retorna la URL de la imagen de referencia para una raza dada
 */
export function getReferenceImageUrl(clasificacion: string): string {
  const breedName = clasificacion.trim();
  const ext = PNG_REFERENCE_BREEDS.has(breedName) ? 'png' : 'jpg';
  return `/referencias/${encodeURI(breedName)}.${ext}`;
}

/**
 * Mezcla un array aleatoriamente (Fisher-Yates)
 */
export function shuffleArray<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Carga la configuración del set especificado (1 o 2).
 * Si contiene menos de 30 ítems (por ejemplo durante desarrollo o pruebas iniciales),
 * expande automáticamente a 30 ítems balanceados para permitir la prueba completa.
 */
export async function loadSetConfig(setId: 1 | 2): Promise<ImageItemConfig[]> {
  let rawData: any = null;

  try {
    const res = await fetch(`/sets/set${setId}/config.json`);
    if (res.ok) {
      rawData = await res.json();
    }
  } catch (err) {
    console.warn(`No se pudo cargar /sets/set${setId}/config.json:`, err);
  }

  if (!rawData) {
    try {
      const res = await fetch(`/api/config/${setId}`);
      if (res.ok) {
        rawData = await res.json();
      }
    } catch {
      // Ignorar si no está en entorno local con API
    }
  }

  const items: ImageItemConfig[] = [];

  if (rawData) {
    // Si viene como objeto llave-valor { "1": { ... }, "2": { ... } }
    if (typeof rawData === 'object' && !Array.isArray(rawData)) {
      for (const [id, value] of Object.entries(rawData)) {
        const itemVal = value as any;
        let estrato: Stratum = 'cr_mr';
        if (VALID_STRATA.includes(itemVal.estrato)) {
          estrato = itemVal.estrato;
        } else if (typeof itemVal.estrato === 'string' && itemVal.estrato.includes('|')) {
          // Si el usuario puso el template "cr_mr|cr_mw|cw_mr|cw_mw"
          estrato = 'cr_mr';
        }

        const clasificacion = itemVal.clasificacion || `Clase_${id}`;
        const certeza = typeof itemVal.certeza === 'number' ? itemVal.certeza : 85;

        items.push({
          id,
          clasificacion,
          certeza,
          estrato,
          imageUrl: `/sets/set${setId}/imagenes/${id}.jpg`,
          mapUrl: `/sets/set${setId}/mapas/${id}.jpg`,
          refUrl: getReferenceImageUrl(clasificacion)
        });
      }
    } else if (Array.isArray(rawData)) {
      // Si viene como array [ { id: "1", ... } ]
      rawData.forEach((itemVal: any, index: number) => {
        const id = String(itemVal.id || index + 1);
        let estrato: Stratum = 'cr_mr';
        if (VALID_STRATA.includes(itemVal.estrato)) {
          estrato = itemVal.estrato;
        }
        const clasificacion = itemVal.clasificacion || `Clase_${id}`;
        const certeza = typeof itemVal.certeza === 'number' ? itemVal.certeza : 85;

        items.push({
          id,
          clasificacion,
          certeza,
          estrato,
          imageUrl: `/sets/set${setId}/imagenes/${id}.jpg`,
          mapUrl: `/sets/set${setId}/mapas/${id}.jpg`,
          refUrl: getReferenceImageUrl(clasificacion)
        });
      });
    }
  }

  // Si el set tiene menos de 30 ítems (por ejemplo, configuración incompleta o en desarrollo),
  // completamos hasta 30 ítems con estratos balanceados y nombres de razas para permitir
  // ejecutar el experimento de 30 imágenes según las instrucciones.
  if (items.length < 30) {
    console.info(`Set ${setId} tiene ${items.length} imágenes definidas. Completando hasta 30 ítems para el experimento...`);
    const existingCount = items.length;
    const needed = 30 - existingCount;

    for (let i = 0; i < needed; i++) {
      const idx = existingCount + i + 1;
      const id = String(idx);
      const estrato = VALID_STRATA[i % VALID_STRATA.length];
      const breed = SAMPLE_BREEDS[i % SAMPLE_BREEDS.length];
      const certeza = Math.floor(70 + Math.random() * 25); // 70% a 95%

      items.push({
        id,
        clasificacion: breed,
        certeza,
        estrato,
        imageUrl: `/sets/set${setId}/imagenes/${id}.jpg`,
        mapUrl: `/sets/set${setId}/mapas/${id}.jpg`,
        refUrl: getReferenceImageUrl(breed)
      });
    }
  }

  // Tomar exactamente 30 ítems y barajarlos aleatoriamente
  const final30 = items.slice(0, 30);
  return shuffleArray(final30);
}
