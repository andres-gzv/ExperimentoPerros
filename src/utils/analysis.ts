import {
  ConsolidatedBlockData,
  ExactSequenceCode,
  ExperimentSequence,
  PairedDifferences,
  RawExperimentBundle,
  RawTlxSurveyData,
  Stratum,
  StratumDelta,
  WideExperimentRow
} from '../types';
import { calculateMetrics, calculateStratumMetrics, STRATA } from './metrics';

function diff(bVal: number | undefined | null, aVal: number | undefined | null): number | null {
  if (bVal === undefined || bVal === null || aVal === undefined || aVal === null) {
    return null;
  }
  if (Number.isNaN(bVal) || Number.isNaN(aVal)) {
    return null;
  }
  return Number((bVal - aVal).toFixed(2));
}

function emptyPairedDifferences(): PairedDifferences {
  const por_estrato = {} as Record<Stratum, StratumDelta>;
  for (const s of STRATA) {
    por_estrato[s] = {
      estrato: s,
      delta_tasa_acierto: null,
      delta_mediana_latencia_ms: null,
      delta_promedio_latencia_ms: null
    };
  }
  return {
    delta_exactitud_global: null,
    delta_exactitud_atajos: null,
    delta_sensibilidad: null,
    delta_especificidad: null,
    delta_exactitud_solo_clase: null,
    delta_mediana_latencia_ms: null,
    delta_total_time_ms: null,
    delta_cr_mw_espurio: null,
    delta_raw_tlx_score: null,
    delta_demanda_mental: null,
    delta_demanda_fisica: null,
    delta_demanda_temporal: null,
    delta_rendimiento_invertido: null,
    delta_esfuerzo: null,
    delta_nivel_frustracion: null,
    por_estrato
  };
}

/**
 * Calcula las diferencias pareadas intra-sujeto (Tratamiento B - Control A).
 */
export function calculatePairedDifferences(
  blockA: ConsolidatedBlockData | null,
  blockB: ConsolidatedBlockData | null
): PairedDifferences {
  if (!blockA || !blockB) {
    return emptyPairedDifferences();
  }

  const por_estrato = {} as Record<Stratum, StratumDelta>;
  for (const s of STRATA) {
    const sA = blockA.metrics.por_estrato[s];
    const sB = blockB.metrics.por_estrato[s];
    por_estrato[s] = {
      estrato: s,
      delta_tasa_acierto: diff(sB?.tasa_acierto, sA?.tasa_acierto),
      delta_mediana_latencia_ms: diff(sB?.mediana_latencia_ms, sA?.mediana_latencia_ms),
      delta_promedio_latencia_ms: diff(sB?.promedio_latencia_ms, sA?.promedio_latencia_ms)
    };
  }

  // Acierto espurio en cr_mw: % de ítems cr_mw aceptados incorrectamente = 100 - tasa_acierto
  const spA = blockA.metrics.por_estrato.cr_mw.total_items > 0
    ? Number(((blockA.metrics.por_estrato.cr_mw.accepted_count / blockA.metrics.por_estrato.cr_mw.total_items) * 100).toFixed(2))
    : null;
  const spB = blockB.metrics.por_estrato.cr_mw.total_items > 0
    ? Number(((blockB.metrics.por_estrato.cr_mw.accepted_count / blockB.metrics.por_estrato.cr_mw.total_items) * 100).toFixed(2))
    : null;

  const tlxA = blockA.tlx;
  const tlxB = blockB.tlx;

  return {
    delta_exactitud_global: diff(blockB.metrics.exactitud_global, blockA.metrics.exactitud_global),
    delta_exactitud_atajos: diff(blockB.metrics.exactitud_atajos, blockA.metrics.exactitud_atajos),
    delta_sensibilidad: diff(blockB.metrics.sensibilidad, blockA.metrics.sensibilidad),
    delta_especificidad: diff(blockB.metrics.especificidad, blockA.metrics.especificidad),
    delta_exactitud_solo_clase: diff(blockB.metrics.exactitud_solo_clase, blockA.metrics.exactitud_solo_clase),
    delta_mediana_latencia_ms: diff(blockB.metrics.mediana_latencia_ms, blockA.metrics.mediana_latencia_ms),
    delta_total_time_ms: diff(blockB.total_time_ms, blockA.total_time_ms),
    delta_cr_mw_espurio: diff(spB, spA),
    delta_raw_tlx_score: diff(tlxB?.raw_tlx_score, tlxA?.raw_tlx_score),
    delta_demanda_mental: diff(tlxB?.demanda_mental, tlxA?.demanda_mental),
    delta_demanda_fisica: diff(tlxB?.demanda_fisica, tlxA?.demanda_fisica),
    delta_demanda_temporal: diff(tlxB?.demanda_temporal, tlxA?.demanda_temporal),
    delta_rendimiento_invertido: diff(tlxB?.rendimiento_invertido, tlxA?.rendimiento_invertido),
    delta_esfuerzo: diff(tlxB?.esfuerzo, tlxA?.esfuerzo),
    delta_nivel_frustracion: diff(tlxB?.nivel_frustracion, tlxA?.nivel_frustracion),
    por_estrato
  };
}

function findSurveyForBlock(
  surveys: RawExperimentBundle['surveys'],
  blockNumber: 1 | 2
): RawTlxSurveyData | null {
  const byNumber = surveys.find(s => Number(s.responses?.block_number) === blockNumber);
  if (byNumber) return byNumber.responses;
  const expectedType = blockNumber === 1 ? 'intermediate' : 'final';
  const byType = surveys.find(s => s.survey_type === expectedType);
  return byType ? byType.responses : null;
}

function buildConsolidatedBlock(
  rawBlock: RawExperimentBundle['blocks'][number],
  surveys: RawExperimentBundle['surveys']
): ConsolidatedBlockData {
  const blockNumber = (rawBlock.block_number === 2 ? 2 : 1) as 1 | 2;
  const setId = (rawBlock.set_id === 2 ? 2 : 1) as 1 | 2;
  const items = rawBlock.items || [];
  const por_estrato = calculateStratumMetrics(items);

  // Si hay ítems disponibles, recalculamos o complementamos; si no, usamos los valores almacenados
  const computed = items.length > 0 ? calculateMetrics(items) : null;

  return {
    block_result_id: rawBlock.id,
    block_number: blockNumber,
    set_id: setId,
    has_map: Boolean(rawBlock.has_map),
    condition_id: rawBlock.condition_id,
    total_time_ms: Number(rawBlock.total_time_ms || 0),
    metrics: {
      exactitud_global: rawBlock.exactitud_global ?? computed?.exactitud_global ?? 0,
      exactitud_atajos: rawBlock.exactitud_atajos ?? computed?.exactitud_atajos ?? 0,
      sensibilidad: rawBlock.sensibilidad ?? computed?.sensibilidad ?? 0,
      especificidad: rawBlock.especificidad ?? computed?.especificidad ?? 0,
      exactitud_solo_clase: rawBlock.exactitud_solo_clase ?? computed?.exactitud_solo_clase ?? 0,
      mediana_latencia_ms: rawBlock.mediana_latencia_ms ?? computed?.mediana_latencia_ms ?? 0,
      por_estrato
    },
    es_legitimo: rawBlock.es_legitimo !== false,
    motivo_ilegitimo: rawBlock.motivo_ilegitimo || null,
    tlx: findSurveyForBlock(surveys, blockNumber)
  };
}

/**
 * Consolida los experimentos en formato ancho (1 fila por experiment_id),
 * emparejando Control A (sin mapa) y Tratamiento B (con mapa) junto con sus deltas.
 */
export function consolidateExperimentsWide(bundles: RawExperimentBundle[]): WideExperimentRow[] {
  return bundles.map(bundle => {
    const { experiment, blocks, surveys } = bundle;
    const rawBlockA = blocks.find(b => !b.has_map) || null;
    const rawBlockB = blocks.find(b => b.has_map) || null;

    const block_A = rawBlockA ? buildConsolidatedBlock(rawBlockA, surveys) : null;
    const block_B = rawBlockB ? buildConsolidatedBlock(rawBlockB, surveys) : null;

    let secuencia: ExperimentSequence = 'incompleto';
    let secuencia_exacta: ExactSequenceCode = 'incompleto';
    if (block_A && block_B) {
      secuencia = block_A.block_number === 1 ? 'sin_mapa->con_mapa' : 'con_mapa->sin_mapa';
      if (block_A.block_number === 1 && block_A.set_id === 1) {
        secuencia_exacta = 'S1';
      } else if (block_B.block_number === 1 && block_B.set_id === 1) {
        secuencia_exacta = 'S2';
      } else if (block_A.block_number === 1 && block_A.set_id === 2) {
        secuencia_exacta = 'S3';
      } else if (block_B.block_number === 1 && block_B.set_id === 2) {
        secuencia_exacta = 'S4';
      }
    }

    const has_block_A = Boolean(block_A);
    const has_block_B = Boolean(block_B);
    const has_survey_A = Boolean(block_A?.tlx);
    const has_survey_B = Boolean(block_B?.tlx);
    const is_paired_complete = has_block_A && has_block_B;
    const is_full_complete = Boolean(experiment.completed) && is_paired_complete && has_survey_A && has_survey_B;

    const expLegitimo = experiment.es_legitimo !== false
      && (block_A ? block_A.es_legitimo : true)
      && (block_B ? block_B.es_legitimo : true);

    const deltas = calculatePairedDifferences(block_A, block_B);

    return {
      experiment_id: experiment.id,
      created_at: experiment.created_at,
      completed_at: experiment.completed_at,
      completed: Boolean(experiment.completed),
      academic_level: experiment.academic_level,
      ai_experience: experiment.ai_experience,
      dog_breed_knowledge: experiment.dog_breed_knowledge || 'No especificado',
      es_legitimo: expLegitimo,
      motivo_ilegitimo: experiment.motivo_ilegitimo,
      secuencia,
      secuencia_exacta,
      has_block_A,
      has_block_B,
      has_survey_A,
      has_survey_B,
      is_paired_complete,
      is_full_complete,
      block_A,
      block_B,
      deltas
    };
  });
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Resumen confirmatorio de una hipótesis para exportación (ej. H4 en CSV ancho).
 */
export interface HypothesisCsvSummary {
  id: 'H1' | 'H2' | 'H3' | 'H4';
  n: number;
  tStat: number | null;
  rawPT: number | null;
  holmPT: number | null;
  significantT: boolean;
  wilcoxonW: number | null;
  rawPW: number | null;
  holmPW: number | null;
  significantWilcoxon: boolean;
}

/**
 * Convierte las filas consolidadas en formato ancho a CSV listo para R, Python, SPSS o JASP.
 */
export function exportWideRowsToCsv(
  rows: WideExperimentRow[],
  h4Summary?: HypothesisCsvSummary
): string {
  const headers: string[] = [
    'experiment_id',
    'created_at',
    'completed_at',
    'completed',
    'academic_level',
    'ai_experience',
    'dog_breed_knowledge',
    'es_legitimo',
    'motivo_ilegitimo',
    'secuencia',
    'secuencia_exacta',
    'has_block_A',
    'has_block_B',
    'has_survey_A',
    'has_survey_B',
    'is_paired_complete',
    'is_full_complete',
    // Bloque Sin Mapa (Control)
    'sin_mapa_block_number',
    'sin_mapa_set_id',
    'sin_mapa_condition_id',
    'sin_mapa_total_time_ms',
    'sin_mapa_exactitud_global',
    'sin_mapa_exactitud_atajos',
    'sin_mapa_sensibilidad',
    'sin_mapa_especificidad',
    'sin_mapa_exactitud_solo_clase',
    'sin_mapa_mediana_latencia_ms',
    'sin_mapa_es_legitimo',
    // Estratos Sin Mapa
    ...STRATA.flatMap(s => [
      `sin_mapa_${s}_total_items`,
      `sin_mapa_${s}_correct_count`,
      `sin_mapa_${s}_tasa_acierto`,
      `sin_mapa_${s}_mediana_latencia_ms`,
      `sin_mapa_${s}_promedio_latencia_ms`
    ]),
    // TLX Sin Mapa
    'sin_mapa_raw_tlx_score',
    'sin_mapa_demanda_mental',
    'sin_mapa_demanda_fisica',
    'sin_mapa_demanda_temporal',
    'sin_mapa_rendimiento',
    'sin_mapa_rendimiento_invertido',
    'sin_mapa_esfuerzo',
    'sin_mapa_nivel_frustracion',
    'sin_mapa_tlx_comments',
    // Bloque Con Mapa Grad-CAM (Tratamiento)
    'con_mapa_block_number',
    'con_mapa_set_id',
    'con_mapa_condition_id',
    'con_mapa_total_time_ms',
    'con_mapa_exactitud_global',
    'con_mapa_exactitud_atajos',
    'con_mapa_sensibilidad',
    'con_mapa_especificidad',
    'con_mapa_exactitud_solo_clase',
    'con_mapa_mediana_latencia_ms',
    'con_mapa_es_legitimo',
    // Estratos Con Mapa
    ...STRATA.flatMap(s => [
      `con_mapa_${s}_total_items`,
      `con_mapa_${s}_correct_count`,
      `con_mapa_${s}_tasa_acierto`,
      `con_mapa_${s}_mediana_latencia_ms`,
      `con_mapa_${s}_promedio_latencia_ms`
    ]),
    // TLX Con Mapa
    'con_mapa_raw_tlx_score',
    'con_mapa_demanda_mental',
    'con_mapa_demanda_fisica',
    'con_mapa_demanda_temporal',
    'con_mapa_rendimiento',
    'con_mapa_rendimiento_invertido',
    'con_mapa_esfuerzo',
    'con_mapa_nivel_frustracion',
    'con_mapa_tlx_comments',
    // Diferencias pareadas (Con mapa - Sin mapa)
    'diff_con_vs_sin_exactitud_global',
    'diff_con_vs_sin_exactitud_atajos',
    'diff_con_vs_sin_cr_mw_espurio',
    'diff_con_vs_sin_sensibilidad',
    'diff_con_vs_sin_especificidad',
    'diff_con_vs_sin_exactitud_solo_clase',
    'diff_con_vs_sin_mediana_latencia_ms',
    'diff_con_vs_sin_total_time_ms',
    ...STRATA.flatMap(s => [
      `diff_con_vs_sin_${s}_tasa_acierto`,
      `diff_con_vs_sin_${s}_mediana_latencia_ms`,
      `diff_con_vs_sin_${s}_promedio_latencia_ms`
    ]),
    'diff_con_vs_sin_raw_tlx_score',
    'diff_con_vs_sin_demanda_mental',
    'diff_con_vs_sin_demanda_fisica',
    'diff_con_vs_sin_demanda_temporal',
    'diff_con_vs_sin_rendimiento_invertido',
    'diff_con_vs_sin_esfuerzo',
    'diff_con_vs_sin_nivel_frustracion',
    // Resumen confirmatorio H4 (Raw NASA-TLX, Holm k=4, alpha=0.05)
    'h4_tlx_n',
    'h4_tlx_t_stat',
    'h4_tlx_t_p_raw',
    'h4_tlx_t_p_holm_k4',
    'h4_tlx_t_sig_alpha005',
    'h4_tlx_wilcoxon_w',
    'h4_tlx_wilcoxon_p_raw',
    'h4_tlx_wilcoxon_p_holm_k4',
    'h4_tlx_wilcoxon_sig_alpha005'
  ];

  const lines = [headers.join(',')];

  for (const r of rows) {
    const a = r.block_A;
    const b = r.block_B;
    const d = r.deltas;

    const values: unknown[] = [
      r.experiment_id,
      r.created_at,
      r.completed_at,
      r.completed,
      r.academic_level,
      r.ai_experience,
      r.dog_breed_knowledge,
      r.es_legitimo,
      r.motivo_ilegitimo,
      r.secuencia,
      r.secuencia_exacta,
      r.has_block_A,
      r.has_block_B,
      r.has_survey_A,
      r.has_survey_B,
      r.is_paired_complete,
      r.is_full_complete,
      // A
      a?.block_number,
      a?.set_id,
      a?.condition_id,
      a?.total_time_ms,
      a?.metrics.exactitud_global,
      a?.metrics.exactitud_atajos,
      a?.metrics.sensibilidad,
      a?.metrics.especificidad,
      a?.metrics.exactitud_solo_clase,
      a?.metrics.mediana_latencia_ms,
      a?.es_legitimo,
      ...STRATA.flatMap(s => [
        a?.metrics.por_estrato[s].total_items,
        a?.metrics.por_estrato[s].correct_count,
        a?.metrics.por_estrato[s].tasa_acierto,
        a?.metrics.por_estrato[s].mediana_latencia_ms,
        a?.metrics.por_estrato[s].promedio_latencia_ms
      ]),
      a?.tlx?.raw_tlx_score,
      a?.tlx?.demanda_mental,
      a?.tlx?.demanda_fisica,
      a?.tlx?.demanda_temporal,
      a?.tlx?.rendimiento,
      a?.tlx?.rendimiento_invertido,
      a?.tlx?.esfuerzo,
      a?.tlx?.nivel_frustracion,
      a?.tlx?.comments,
      // B
      b?.block_number,
      b?.set_id,
      b?.condition_id,
      b?.total_time_ms,
      b?.metrics.exactitud_global,
      b?.metrics.exactitud_atajos,
      b?.metrics.sensibilidad,
      b?.metrics.especificidad,
      b?.metrics.exactitud_solo_clase,
      b?.metrics.mediana_latencia_ms,
      b?.es_legitimo,
      ...STRATA.flatMap(s => [
        b?.metrics.por_estrato[s].total_items,
        b?.metrics.por_estrato[s].correct_count,
        b?.metrics.por_estrato[s].tasa_acierto,
        b?.metrics.por_estrato[s].mediana_latencia_ms,
        b?.metrics.por_estrato[s].promedio_latencia_ms
      ]),
      b?.tlx?.raw_tlx_score,
      b?.tlx?.demanda_mental,
      b?.tlx?.demanda_fisica,
      b?.tlx?.demanda_temporal,
      b?.tlx?.rendimiento,
      b?.tlx?.rendimiento_invertido,
      b?.tlx?.esfuerzo,
      b?.tlx?.nivel_frustracion,
      b?.tlx?.comments,
      // Deltas
      d.delta_exactitud_global,
      d.delta_exactitud_atajos,
      d.delta_cr_mw_espurio,
      d.delta_sensibilidad,
      d.delta_especificidad,
      d.delta_exactitud_solo_clase,
      d.delta_mediana_latencia_ms,
      d.delta_total_time_ms,
      ...STRATA.flatMap(s => [
        d.por_estrato[s].delta_tasa_acierto,
        d.por_estrato[s].delta_mediana_latencia_ms,
        d.por_estrato[s].delta_promedio_latencia_ms
      ]),
      d.delta_raw_tlx_score,
      d.delta_demanda_mental,
      d.delta_demanda_fisica,
      d.delta_demanda_temporal,
      d.delta_rendimiento_invertido,
      d.delta_esfuerzo,
      d.delta_nivel_frustracion,
      // H4 confirmatoria (Holm k=4)
      h4Summary?.n,
      h4Summary?.tStat,
      h4Summary?.rawPT,
      h4Summary?.holmPT,
      h4Summary ? h4Summary.significantT : undefined,
      h4Summary?.wilcoxonW,
      h4Summary?.rawPW,
      h4Summary?.holmPW,
      h4Summary ? h4Summary.significantWilcoxon : undefined
    ];

    lines.push(values.map(escapeCsvCell).join(','));
  }

  return lines.join('\n');
}
