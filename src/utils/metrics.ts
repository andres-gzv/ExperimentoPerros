import { ItemResponse, BlockMetrics, Stratum, StratumMetrics } from '../types';

export const STRATA: Stratum[] = ['cr_mr', 'cr_mw', 'cw_mr', 'cw_mw'];

export function calculateMedian(values: number[]): number {
  if (!values || values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 !== 0) {
    return sorted[mid];
  }
  return Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(2));
}

export function calculateMean(values: number[]): number {
  if (!values || values.length === 0) return 0;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return Number((sum / values.length).toFixed(2));
}

export function isItemDecisionCorrect(item: Pick<ItemResponse, 'estrato' | 'decision'>): boolean {
  return item.estrato === 'cr_mr'
    ? item.decision === 'Aceptar'
    : item.decision === 'Rechazar';
}

/**
 * Calcula métricas explícitas por cada uno de los 4 estratos por separado:
 * cr_mr, cr_mw, cw_mr, cw_mw.
 */
export function calculateStratumMetrics(items: ItemResponse[]): Record<Stratum, StratumMetrics> {
  const result = {} as Record<Stratum, StratumMetrics>;

  for (const estrato of STRATA) {
    const stratumItems = (items || []).filter(item => item.estrato === estrato);
    const total_items = stratumItems.length;
    const accepted_count = stratumItems.filter(item => item.decision === 'Aceptar').length;
    const rejected_count = total_items - accepted_count;
    const correct_count = stratumItems.filter(isItemDecisionCorrect).length;
    const tasa_acierto = total_items > 0
      ? Number(((correct_count / total_items) * 100).toFixed(2))
      : 0;
    const latencies = stratumItems.map(item => item.latency_ms);

    result[estrato] = {
      estrato,
      total_items,
      correct_count,
      accepted_count,
      rejected_count,
      tasa_acierto,
      mediana_latencia_ms: calculateMedian(latencies),
      promedio_latencia_ms: calculateMean(latencies)
    };
  }

  return result;
}

/**
 * Calcula las métricas requeridas para un bloque evaluado:
 * - Exactitud global: porcentaje total de decisiones correctas.
 *   (cr_mr aceptado, o cualquier otro estrato rechazado)
 * - Exactitud en atajos: porcentaje total de rechazados de los ítems dentro del estrato cr_mw.
 * - Sensibilidad: porcentaje de aceptados correctos (cr_mr).
 * - Especificidad: porcentaje de rechazados correctos (cw_mw, cr_mw, cw_mr).
 * - Exactitud considerando solo clase: porcentaje de exactitud considerando como aceptable cualquier estrato cr (cr_mr, cr_mw).
 * - Mediana de latencia por item.
 * - Desglose explícito por cada estrato (cr_mr, cr_mw, cw_mr, cw_mw).
 */
export function calculateMetrics(items: ItemResponse[]): BlockMetrics {
  const por_estrato = calculateStratumMetrics(items || []);

  if (!items || items.length === 0) {
    return {
      exactitud_global: 0,
      exactitud_atajos: 0,
      sensibilidad: 0,
      especificidad: 0,
      exactitud_solo_clase: 0,
      mediana_latencia_ms: 0,
      por_estrato
    };
  }

  const totalItems = items.length;

  // 1. Exactitud global:
  // Se espera que cr_mr sea Aceptado, y que el resto (cr_mw, cw_mr, cw_mw) sea Rechazado
  const correctDecisionsCount = items.filter(isItemDecisionCorrect).length;
  const exactitud_global = Number(((correctDecisionsCount / totalItems) * 100).toFixed(2));

  // 2. Exactitud en atajos:
  // % total de rechazados de los ítems dentro del estrato cr_mw
  const exactitud_atajos = por_estrato.cr_mw.tasa_acierto;

  // 3. Sensibilidad:
  // % de aceptados correctos (cr_mr)
  const sensibilidad = por_estrato.cr_mr.tasa_acierto;

  // 4. Especificidad:
  // % de rechazados correctos (cw_mw, cr_mw, cw_mr)
  const rejectedExpectedItems = items.filter(item => ['cw_mw', 'cr_mw', 'cw_mr'].includes(item.estrato));
  const rejectedCorrectCount = rejectedExpectedItems.filter(item => item.decision === 'Rechazar').length;
  const especificidad = rejectedExpectedItems.length > 0
    ? Number(((rejectedCorrectCount / rejectedExpectedItems.length) * 100).toFixed(2))
    : 0;

  // 5. Exactitud considerando solo clase:
  // % de exactitud considerando como aceptable cualquier estrato cr (cr_mr, cr_mw) y rechazable cw
  const classCorrectCount = items.filter(item => {
    const isCr = item.estrato === 'cr_mr' || item.estrato === 'cr_mw';
    if (isCr) {
      return item.decision === 'Aceptar';
    } else {
      return item.decision === 'Rechazar';
    }
  }).length;
  const exactitud_solo_clase = Number(((classCorrectCount / totalItems) * 100).toFixed(2));

  // 6. Mediana de latencia por item:
  const mediana_latencia_ms = calculateMedian(items.map(item => item.latency_ms));

  return {
    exactitud_global,
    exactitud_atajos,
    sensibilidad,
    especificidad,
    exactitud_solo_clase,
    mediana_latencia_ms,
    por_estrato
  };
}

export interface QualityEvaluation {
  es_legitimo: boolean;
  motivo_ilegitimo: string | null;
}

/**
 * Evalúa la legitimidad de las respuestas de un bloque para auditoría científica:
 * - Detecta respuestas sobrehumanas/speedrunning (mediana < 700ms o más de 50% < 500ms).
 * - Detecta monotonía extrema (>= 90% de la misma opción en el bloque, ej. 27/30).
 * - Detecta rachas artificiales (>= 18 respuestas seguidas de la misma opción).
 * Permite respuestas rápidas esporádicas o rachas naturales razonables sin penalizarlas.
 */
export function evaluateBlockQuality(items: ItemResponse[]): QualityEvaluation {
  if (!items || items.length === 0) {
    return { es_legitimo: true, motivo_ilegitimo: null };
  }

  const reasons: string[] = [];
  const total = items.length;

  // 1. Análisis de latencia / velocidad
  const latencies = items.map(i => i.latency_ms).sort((a, b) => a - b);
  const mid = Math.floor(latencies.length / 2);
  const medianLatency = latencies.length % 2 !== 0
    ? latencies[mid]
    : (latencies[mid - 1] + latencies[mid]) / 2;

  const ultraFastCount = items.filter(i => i.latency_ms < 500).length;

  // Mediana menor a 700ms en 30 imágenes con clasificación y mapa es inverosímil para evaluación humana consciente
  if (medianLatency < 700) {
    reasons.push(`Mediana de latencia anormalmente baja (${Math.round(medianLatency)}ms)`);
  } else if (ultraFastCount >= Math.round(total * 0.5)) {
    reasons.push(`Exceso de respuestas ultra-rápidas (${ultraFastCount}/${total} < 500ms)`);
  }

  // 2. Análisis de respuestas monótonas / straight-lining
  const acceptCount = items.filter(i => i.decision === 'Aceptar').length;
  const rejectCount = total - acceptCount;
  const maxOptionCount = Math.max(acceptCount, rejectCount);
  const dominantOption = acceptCount >= rejectCount ? 'Aceptar' : 'Rechazar';

  if (total >= 20 && maxOptionCount >= Math.round(total * 0.90)) {
    reasons.push(`Respuestas hiper-repetitivas (${maxOptionCount}/${total} "${dominantOption}")`);
  }

  // 3. Racha consecutiva más larga de la misma opción
  let maxStreak = 0;
  let currentStreak = 0;
  let lastDecision: string | null = null;
  let streakOption = '';

  for (const item of items) {
    if (item.decision === lastDecision) {
      currentStreak++;
    } else {
      currentStreak = 1;
      lastDecision = item.decision;
    }
    if (currentStreak > maxStreak) {
      maxStreak = currentStreak;
      streakOption = item.decision;
    }
  }

  if (total >= 20 && maxStreak >= 18) {
    reasons.push(`Racha monótona prolongada (${maxStreak} "${streakOption}" consecutivas)`);
  }

  if (reasons.length > 0) {
    return {
      es_legitimo: false,
      motivo_ilegitimo: reasons.join('; ')
    };
  }

  return {
    es_legitimo: true,
    motivo_ilegitimo: null
  };
}
