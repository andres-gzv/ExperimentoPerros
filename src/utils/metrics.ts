import { ItemResponse, BlockMetrics } from '../types';

/**
 * Calcula las métricas requeridas para un bloque evaluado:
 * - Exactitud global: porcentaje total de decisiones correctas.
 *   (cr_mr aceptado, o cualquier otro estrato rechazado)
 * - Exactitud en atajos: porcentaje total de rechazados de los ítems dentro del estrato cr_mw.
 * - Sensibilidad: porcentaje de aceptados correctos (cr_mr).
 * - Especificidad: porcentaje de rechazados correctos (cw_mw, cr_mw, cw_mr).
 * - Exactitud considerando solo clase: porcentaje de exactitud considerando como aceptable cualquier estrato cr (cr_mr, cr_mw).
 * - Mediana de latencia por item.
 */
export function calculateMetrics(items: ItemResponse[]): BlockMetrics {
  if (!items || items.length === 0) {
    return {
      exactitud_global: 0,
      exactitud_atajos: 0,
      sensibilidad: 0,
      especificidad: 0,
      exactitud_solo_clase: 0,
      mediana_latencia_ms: 0
    };
  }

  const totalItems = items.length;

  // 1. Exactitud global:
  // Se espera que cr_mr sea Aceptado, y que el resto (cr_mw, cw_mr, cw_mw) sea Rechazado
  const correctDecisionsCount = items.filter(item => {
    if (item.estrato === 'cr_mr') {
      return item.decision === 'Aceptar';
    } else {
      return item.decision === 'Rechazar';
    }
  }).length;
  const exactitud_global = Number(((correctDecisionsCount / totalItems) * 100).toFixed(2));

  // 2. Exactitud en atajos:
  // % total de rechazados de los ítems dentro del estrato cr_mw
  const shortcutItems = items.filter(item => item.estrato === 'cr_mw');
  const shortcutRejectedCount = shortcutItems.filter(item => item.decision === 'Rechazar').length;
  const exactitud_atajos = shortcutItems.length > 0
    ? Number(((shortcutRejectedCount / shortcutItems.length) * 100).toFixed(2))
    : 0;

  // 3. Sensibilidad:
  // % de aceptados correctos (cr_mr)
  const crMrItems = items.filter(item => item.estrato === 'cr_mr');
  const crMrAcceptedCount = crMrItems.filter(item => item.decision === 'Aceptar').length;
  const sensibilidad = crMrItems.length > 0
    ? Number(((crMrAcceptedCount / crMrItems.length) * 100).toFixed(2))
    : 0;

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
  const latencies = items.map(item => item.latency_ms).sort((a, b) => a - b);
  let mediana_latencia_ms = 0;
  const mid = Math.floor(latencies.length / 2);
  if (latencies.length % 2 !== 0) {
    mediana_latencia_ms = latencies[mid];
  } else {
    mediana_latencia_ms = Number(((latencies[mid - 1] + latencies[mid]) / 2).toFixed(2));
  }

  return {
    exactitud_global,
    exactitud_atajos,
    sensibilidad,
    especificidad,
    exactitud_solo_clase,
    mediana_latencia_ms
  };
}
