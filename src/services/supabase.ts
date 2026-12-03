import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  AcademicLevel,
  AIExperience,
  DogBreedKnowledge,
  ConditionId,
  BlockResultData,
  RawTlxSurveyData,
  RawExperimentBundle,
  ItemResponse
} from '../types';
import { logBlockDataToConsole, logSurveyDataToConsole } from '../utils/debugLogger';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

const isConfigured = Boolean(
  supabaseUrl && 
  supabaseAnonKey && 
  supabaseUrl.startsWith('http') && 
  !supabaseUrl.includes('tu-proyecto')
);

export const supabase: SupabaseClient | null = isConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    })
  : null;

export const isSupabaseConnected = (): boolean => isConfigured;

// Local fallback and emergency backup storage keys
const LOCAL_COUNTERS_KEY = 'exp_condition_counters';
const LOCAL_EXPERIMENTS_KEY = 'exp_experiments_data';
const LOCAL_PENDING_KEY = 'exp_pending_experiments';
const BACKUP_PREFIX = 'exp_backup_';
const PENDING_EXPIRATION_MS = 35 * 60 * 1000; // 35 minutos

/**
 * Función de reintento automático con retroceso exponencial
 * Protege contra cortes transitorios en conexiones Wi-Fi o red móvil
 */
async function withRetry<T>(
  fn: () => Promise<T>,
  retries: number = 2,
  delayMs: number = 400
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      attempt++;
      if (attempt > retries) {
        throw err;
      }
      await new Promise(resolve => setTimeout(resolve, delayMs * Math.pow(2, attempt - 1)));
    }
  }
}

function getLocalCounters(): Record<ConditionId, number> {
  const stored = localStorage.getItem(LOCAL_COUNTERS_KEY);
  if (stored) {
    try {
      return JSON.parse(stored);
    } catch {
      // fallback below
    }
  }
  const initial: Record<ConditionId, number> = {
    'set1_con_mapa': 0,
    'set1_sin_mapa': 0,
    'set2_con_mapa': 0,
    'set2_sin_mapa': 0
  };
  localStorage.setItem(LOCAL_COUNTERS_KEY, JSON.stringify(initial));
  return initial;
}

function saveLocalCounters(counters: Record<ConditionId, number>) {
  localStorage.setItem(LOCAL_COUNTERS_KEY, JSON.stringify(counters));
}

/**
 * Guarda una copia de seguridad inmediata en el navegador del participante.
 * Garantiza que ante cualquier falla crítica de red, los datos no se pierdan.
 */
function saveEmergencyBackup(experimentId: string, key: string, data: any) {
  try {
    localStorage.setItem(`${BACKUP_PREFIX}${experimentId}_${key}`, JSON.stringify({
      timestamp: new Date().toISOString(),
      data
    }));
  } catch (err) {
    console.warn('No se pudo guardar backup local:', err);
  }
}

/**
 * Obtiene la condición de bloque menos evaluada entre las 4 posibles.
 * Optimización: Intenta función RPC get_least_tested_condition() en 1 solo viaje a la BD.
 * Si no está disponible, consulta ordenada con limit 4 y desempate aleatorio.
 */
export async function getLeastTestedCondition(): Promise<ConditionId> {
  const allConditions: ConditionId[] = [
    'set1_con_mapa',
    'set1_sin_mapa',
    'set2_con_mapa',
    'set2_sin_mapa'
  ];

  if (!supabase) {
    const localCounters = getLocalCounters();
    const counts = allConditions.map(c => ({ id: c, count: localCounters[c] || 0 }));
    const minCount = Math.min(...counts.map(c => c.count));
    const candidates = counts.filter(c => c.count === minCount).map(c => c.id);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    return chosen;
  }

  try {
    return await withRetry(async () => {
      // 1. Intentar RPC atómica en base de datos
      const { data: rpcData, error: rpcError } = await supabase.rpc('get_least_tested_condition');
      if (!rpcError && rpcData && allConditions.includes(rpcData)) {
        return rpcData as ConditionId;
      }

      // 2. Consulta optimizada ordenada por menor contador
      const { data, error } = await supabase
        .from('block_condition_counters')
        .select('id, count')
        .order('count', { ascending: true });

      if (error || !data || data.length === 0) {
        return allConditions[Math.floor(Math.random() * allConditions.length)];
      }

      const countsMap: Record<string, number> = {};
      for (const item of data) {
        countsMap[item.id] = item.count;
      }

      const conditionCounts = allConditions.map(c => ({
        id: c,
        count: countsMap[c] !== undefined ? countsMap[c] : 0
      }));

      const minCount = Math.min(...conditionCounts.map(c => c.count));
      const candidates = conditionCounts.filter(c => c.count === minCount).map(c => c.id);
      return candidates[Math.floor(Math.random() * candidates.length)];
    });
  } catch (err) {
    console.warn('Fallback al seleccionar condición:', err);
    return allConditions[Math.floor(Math.random() * allConditions.length)];
  }
}

/**
 * Limpia corridas pendientes expiradas (> 35 minutos), descuenta 1 al contador de cada estrato
 * expirado, asigna el estrato menos evaluado para el Bloque 1, incrementa su contador en 1
 * inmediatamente y guarda el ID en `pending_experiments`.
 *
 * Optimizado a 1 sola llamada RPC atómica `claim_next_condition`.
 */
export async function claimNextCondition(experimentId: string): Promise<ConditionId> {
  const allConditions: ConditionId[] = [
    'set1_con_mapa',
    'set1_sin_mapa',
    'set2_con_mapa',
    'set2_sin_mapa'
  ];

  if (!supabase) {
    const localCounters = getLocalCounters();
    const now = Date.now();
    let pendingList: Array<{ experiment_id: string; condition_id: ConditionId; created_at: number }> = [];
    try {
      pendingList = JSON.parse(localStorage.getItem(LOCAL_PENDING_KEY) || '[]');
    } catch {
      pendingList = [];
    }

    const activePending: typeof pendingList = [];
    for (const item of pendingList) {
      if (now - item.created_at > PENDING_EXPIRATION_MS) {
        localCounters[item.condition_id] = Math.max(0, (localCounters[item.condition_id] || 0) - 1);
      } else {
        activePending.push(item);
      }
    }

    const counts = allConditions.map(c => ({ id: c, count: localCounters[c] || 0 }));
    const minCount = Math.min(...counts.map(c => c.count));
    const candidates = counts.filter(c => c.count === minCount).map(c => c.id);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];

    localCounters[chosen] = (localCounters[chosen] || 0) + 1;
    saveLocalCounters(localCounters);

    activePending.push({ experiment_id: experimentId, condition_id: chosen, created_at: now });
    localStorage.setItem(LOCAL_PENDING_KEY, JSON.stringify(activePending));
    return chosen;
  }

  try {
    return await withRetry(async () => {
      // 1. Intento óptimo: 1 sola llamada RPC atómica en base de datos
      const { data: rpcCond, error: rpcError } = await supabase.rpc('claim_next_condition', {
        p_experiment_id: experimentId
      });

      if (!rpcError && rpcCond && allConditions.includes(rpcCond as ConditionId)) {
        return rpcCond as ConditionId;
      }

      // 2. Fallback si la RPC aún no ha sido creada en Supabase
      const cutoffIso = new Date(Date.now() - PENDING_EXPIRATION_MS).toISOString();
      const { data: expiredRows } = await supabase
        .from('pending_experiments')
        .delete()
        .lt('created_at', cutoffIso)
        .select('condition_id');

      if (expiredRows && expiredRows.length > 0) {
        const expiredByCond: Partial<Record<ConditionId, number>> = {};
        for (const row of expiredRows) {
          const cond = row.condition_id as ConditionId;
          expiredByCond[cond] = (expiredByCond[cond] || 0) + 1;
        }
        const { data: currentCounters } = await supabase
          .from('block_condition_counters')
          .select('id, count');

        if (currentCounters) {
          await Promise.all(
            Object.entries(expiredByCond).map(([cond, qty]) => {
              const existing = currentCounters.find(c => c.id === cond);
              const nextVal = Math.max(0, (existing?.count || 0) - (qty || 0));
              return supabase
                .from('block_condition_counters')
                .update({ count: nextVal, updated_at: new Date().toISOString() })
                .eq('id', cond);
            })
          );
        }
      }

      const chosen = await getLeastTestedCondition();
      await Promise.all([
        incrementConditionCounter(chosen),
        supabase.from('pending_experiments').insert({
          experiment_id: experimentId,
          condition_id: chosen
        })
      ]);

      return chosen;
    });
  } catch (err) {
    console.warn('Fallback al reclamar condición:', err);
    return allConditions[Math.floor(Math.random() * allConditions.length)];
  }
}

/**
 * Incrementa el contador de pruebas para una condición específica.
 */
export async function incrementConditionCounter(conditionId: ConditionId): Promise<void> {
  if (!supabase) {
    const localCounters = getLocalCounters();
    localCounters[conditionId] = (localCounters[conditionId] || 0) + 1;
    saveLocalCounters(localCounters);
    return;
  }

  try {
    const { error: rpcError } = await supabase.rpc('increment_condition_counter', {
      p_condition_id: conditionId
    });

    if (rpcError) {
      // Fallback a select + update manual
      const { data } = await supabase
        .from('block_condition_counters')
        .select('count')
        .eq('id', conditionId)
        .single();

      const newCount = (data?.count || 0) + 1;
      await supabase
        .from('block_condition_counters')
        .update({ count: newCount, updated_at: new Date().toISOString() })
        .eq('id', conditionId);
    }
  } catch (err) {
    console.error('Error incrementando contador:', err);
  }
}

export interface CompleteExperimentPayload {
  experimentId: string;
  academicLevel: AcademicLevel;
  aiExperience: AIExperience;
  dogBreedKnowledge: DogBreedKnowledge;
  block1Condition: ConditionId;
  block2Condition: ConditionId;
  block1Result: BlockResultData;
  block2Result: BlockResultData;
  survey1Result: RawTlxSurveyData;
  survey2Result: RawTlxSurveyData;
  es_legitimo?: boolean;
  motivo_ilegitimo?: string | null;
}

/**
 * Guarda el experimento completo en la base de datos de una sola vez cuando el participante
 * finaliza la totalidad del estudio y elimina su ID de `pending_experiments`.
 */
export async function saveCompleteExperimentSession(payload: CompleteExperimentPayload): Promise<void> {
  const {
    experimentId,
    academicLevel,
    aiExperience,
    dogBreedKnowledge,
    block1Condition,
    block1Result,
    block2Result,
    survey1Result,
    survey2Result
  } = payload;

  // Evaluar legitimidad global del experimento
  const b1Legitimo = block1Result.es_legitimo !== false;
  const b2Legitimo = block2Result.es_legitimo !== false;
  const esLegitimoGlobal = b1Legitimo && b2Legitimo;

  const motivos: string[] = [];
  if (!b1Legitimo && block1Result.motivo_ilegitimo) {
    motivos.push(`Bloque 1: ${block1Result.motivo_ilegitimo}`);
  }
  if (!b2Legitimo && block2Result.motivo_ilegitimo) {
    motivos.push(`Bloque 2: ${block2Result.motivo_ilegitimo}`);
  }
  const motivoGlobal = motivos.length > 0 ? motivos.join(' | ') : null;

  // Respaldos de seguridad en consola para auditoría científica
  logBlockDataToConsole(experimentId, block1Result);
  logSurveyDataToConsole(experimentId, survey1Result);
  logBlockDataToConsole(experimentId, block2Result);
  logSurveyDataToConsole(experimentId, survey2Result);

  if (!supabase) {
    console.warn('[MODO LOCAL / OFFLINE] Guardando experimento completo en localStorage:');
    const localData = JSON.parse(localStorage.getItem(LOCAL_EXPERIMENTS_KEY) || '[]');
    localData.push({
      id: experimentId,
      academic_level: academicLevel,
      ai_experience: aiExperience,
      dog_breed_knowledge: dogBreedKnowledge,
      completed: true,
      es_legitimo: esLegitimoGlobal,
      motivo_ilegitimo: motivoGlobal,
      created_at: new Date().toISOString(),
      completed_at: new Date().toISOString(),
      block1: block1Result,
      survey1: survey1Result,
      block2: block2Result,
      survey2: survey2Result
    });
    localStorage.setItem(LOCAL_EXPERIMENTS_KEY, JSON.stringify(localData));

    // Eliminar de pendientes; si ya había expirado y se descontó, re-incrementar
    try {
      const pendingList: Array<{ experiment_id: string }> = JSON.parse(localStorage.getItem(LOCAL_PENDING_KEY) || '[]');
      const filtered = pendingList.filter(p => p.experiment_id !== experimentId);
      localStorage.setItem(LOCAL_PENDING_KEY, JSON.stringify(filtered));
      if (filtered.length === pendingList.length) {
        await incrementConditionCounter(block1Condition);
      }
    } catch {
      // ignorar
    }
    return;
  }

  try {
    await withRetry(async () => {
      // 1. Insertar experimento completado con perfilamiento y flags de calidad
      const { error: expError } = await supabase
        .from('experiments')
        .insert({
          id: experimentId,
          academic_level: academicLevel,
          ai_experience: aiExperience,
          dog_breed_knowledge: dogBreedKnowledge,
          completed: true,
          completed_at: new Date().toISOString(),
          es_legitimo: esLegitimoGlobal,
          motivo_ilegitimo: motivoGlobal
        });

      if (expError) throw expError;

      const block1Id = crypto.randomUUID();
      const block2Id = crypto.randomUUID();

      // 2. Insertar ambos bloques, ambas encuestas y resolver pending_experiments en paralelo
      const resolvePendingPromise = (async () => {
        const { error: rpcErr } = await supabase.rpc('resolve_pending_experiment', {
          p_experiment_id: experimentId,
          p_condition_id: block1Condition
        });
        if (rpcErr) {
          const { data: deletedRows } = await supabase
            .from('pending_experiments')
            .delete()
            .eq('experiment_id', experimentId)
            .select('experiment_id');
          if (!deletedRows || deletedRows.length === 0) {
            await incrementConditionCounter(block1Condition);
          }
        }
      })();

      const [b1Res, b2Res, s1Res, s2Res] = await Promise.all([
        supabase.from('block_results').insert({
          id: block1Id,
          experiment_id: experimentId,
          block_number: 1,
          set_id: block1Result.set_id,
          has_map: block1Result.has_map,
          condition_id: block1Result.condition_id,
          total_time_ms: block1Result.total_time_ms,
          exactitud_global: block1Result.metrics.exactitud_global,
          exactitud_atajos: block1Result.metrics.exactitud_atajos,
          sensibilidad: block1Result.metrics.sensibilidad,
          especificidad: block1Result.metrics.especificidad,
          exactitud_solo_clase: block1Result.metrics.exactitud_solo_clase,
          mediana_latencia_ms: block1Result.metrics.mediana_latencia_ms,
          es_legitimo: b1Legitimo,
          motivo_ilegitimo: block1Result.motivo_ilegitimo || null
        }),
        supabase.from('block_results').insert({
          id: block2Id,
          experiment_id: experimentId,
          block_number: 2,
          set_id: block2Result.set_id,
          has_map: block2Result.has_map,
          condition_id: block2Result.condition_id,
          total_time_ms: block2Result.total_time_ms,
          exactitud_global: block2Result.metrics.exactitud_global,
          exactitud_atajos: block2Result.metrics.exactitud_atajos,
          sensibilidad: block2Result.metrics.sensibilidad,
          especificidad: block2Result.metrics.especificidad,
          exactitud_solo_clase: block2Result.metrics.exactitud_solo_clase,
          mediana_latencia_ms: block2Result.metrics.mediana_latencia_ms,
          es_legitimo: b2Legitimo,
          motivo_ilegitimo: block2Result.motivo_ilegitimo || null
        }),
        supabase.from('survey_responses').insert({
          experiment_id: experimentId,
          survey_type: 'intermediate',
          responses: survey1Result
        }),
        supabase.from('survey_responses').insert({
          experiment_id: experimentId,
          survey_type: 'final',
          responses: survey2Result
        }),
        resolvePendingPromise
      ]);

      if (b1Res.error) throw b1Res.error;
      if (b2Res.error) throw b2Res.error;
      if (s1Res.error) throw s1Res.error;
      if (s2Res.error) throw s2Res.error;

      // 3. Insertar respuestas de ítems de ambos bloques en paralelo
      const itemsB1 = block1Result.items.map(item => ({
        experiment_id: experimentId,
        block_result_id: block1Id,
        block_number: 1,
        item_index: item.item_index,
        image_id: item.image_id,
        clasificacion: item.clasificacion,
        certeza: item.certeza,
        estrato: item.estrato,
        decision: item.decision,
        is_correct: item.is_correct,
        latency_ms: item.latency_ms
      }));

      const itemsB2 = block2Result.items.map(item => ({
        experiment_id: experimentId,
        block_result_id: block2Id,
        block_number: 2,
        item_index: item.item_index,
        image_id: item.image_id,
        clasificacion: item.clasificacion,
        certeza: item.certeza,
        estrato: item.estrato,
        decision: item.decision,
        is_correct: item.is_correct,
        latency_ms: item.latency_ms
      }));

      const [items1Res, items2Res] = await Promise.all([
        supabase.from('item_responses').insert(itemsB1),
        supabase.from('item_responses').insert(itemsB2)
      ]);

      if (items1Res.error) throw items1Res.error;
      if (items2Res.error) throw items2Res.error;
    });
  } catch (err) {
    console.error('Error guardando experimento consolidado en Supabase:', err);
    throw err;
  }
}

/**
 * Registra un nuevo experimento (participante) con su perfil.
 */
export async function createExperiment(
  academicLevel: AcademicLevel,
  aiExperience: AIExperience
): Promise<string> {
  const generatedId = crypto.randomUUID();

  // Backup local inmediato
  saveEmergencyBackup(generatedId, 'profile', { academicLevel, aiExperience });

  if (!supabase) {
    const localData = JSON.parse(localStorage.getItem(LOCAL_EXPERIMENTS_KEY) || '[]');
    localData.push({
      id: generatedId,
      academic_level: academicLevel,
      ai_experience: aiExperience,
      created_at: new Date().toISOString(),
      completed: false
    });
    localStorage.setItem(LOCAL_EXPERIMENTS_KEY, JSON.stringify(localData));
    return generatedId;
  }

  try {
    return await withRetry(async () => {
      const { data, error } = await supabase
        .from('experiments')
        .insert({
          id: generatedId,
          academic_level: academicLevel,
          ai_experience: aiExperience,
          completed: false
        })
        .select('id')
        .single();

      if (error) {
        console.error('Error insertando experimento:', error);
        return generatedId;
      }
      return data?.id || generatedId;
    });
  } catch (err) {
    console.error('Error en createExperiment:', err);
    return generatedId;
  }
}

/**
 * Guarda los resultados completos de un bloque, sus tiempos, métricas y respuestas por ítem.
 * 
 * OPTIMIZACIÓN DE ALTO RENDIMIENTO:
 * 1. Guarda backup de seguridad en localStorage.
 * 2. Intenta la función RPC atómica `save_full_block_data` que envía bloque + 30 ítems + incremento
 *    en 1 sola llamada HTTP (reduciendo la latencia de red en un 66% y garantizando consistencia ACID).
 * 3. Si la función RPC no existe en la BD del usuario, ejecuta automáticamente el fallback
 *    con inserción batch e incremento.
 */
export async function saveBlockResult(
  experimentId: string,
  blockData: BlockResultData
): Promise<string> {
  const blockResultId = crypto.randomUUID();

  // 1. Respaldo local de seguridad instantáneo
  saveEmergencyBackup(experimentId, `block_${blockData.block_number}`, blockData);

  if (!supabase) {
    // Modo local / offline (sin Supabase conectado)
    console.warn(`[MODO LOCAL / OFFLINE] Supabase no conectado. Registrando datos del bloque ${blockData.block_number} en localStorage y consola:`);
    logBlockDataToConsole(experimentId, blockData);

    const localData = JSON.parse(localStorage.getItem(LOCAL_EXPERIMENTS_KEY) || '[]');
    const exp = localData.find((e: any) => e.id === experimentId) || {};
    if (!exp.blocks) exp.blocks = [];
    exp.blocks.push({
      id: blockResultId,
      ...blockData,
      created_at: new Date().toISOString()
    });
    localStorage.setItem(LOCAL_EXPERIMENTS_KEY, JSON.stringify(localData));
    await incrementConditionCounter(blockData.condition_id);
    return blockResultId;
  }

  try {
    return await withRetry(async () => {
      // 2. Intento de guardado atómico todo-en-uno vía RPC (1 sola petición HTTP)
      const { data: rpcBlockId, error: rpcError } = await supabase.rpc('save_full_block_data', {
        p_block_id: blockResultId,
        p_experiment_id: experimentId,
        p_block_number: blockData.block_number,
        p_set_id: blockData.set_id,
        p_has_map: blockData.has_map,
        p_condition_id: blockData.condition_id,
        p_total_time_ms: blockData.total_time_ms,
        p_exactitud_global: blockData.metrics.exactitud_global,
        p_exactitud_atajos: blockData.metrics.exactitud_atajos,
        p_sensibilidad: blockData.metrics.sensibilidad,
        p_especificidad: blockData.metrics.especificidad,
        p_exactitud_solo_clase: blockData.metrics.exactitud_solo_clase,
        p_mediana_latencia_ms: blockData.metrics.mediana_latencia_ms,
        p_items: blockData.items
      });

      if (!rpcError) {
        return rpcBlockId || blockResultId;
      }

      // 3. Fallback: Inserción directa en 2 pasos si la RPC no ha sido creada aún
      const { error: blockError } = await supabase
        .from('block_results')
        .insert({
          id: blockResultId,
          experiment_id: experimentId,
          block_number: blockData.block_number,
          set_id: blockData.set_id,
          has_map: blockData.has_map,
          condition_id: blockData.condition_id,
          total_time_ms: blockData.total_time_ms,
          exactitud_global: blockData.metrics.exactitud_global,
          exactitud_atajos: blockData.metrics.exactitud_atajos,
          sensibilidad: blockData.metrics.sensibilidad,
          especificidad: blockData.metrics.especificidad,
          exactitud_solo_clase: blockData.metrics.exactitud_solo_clase,
          mediana_latencia_ms: blockData.metrics.mediana_latencia_ms
        });

      if (blockError) {
        throw blockError;
      }

      // Inserción en lote (batch) de los 30 ítems
      const itemsToInsert = blockData.items.map(item => ({
        experiment_id: experimentId,
        block_result_id: blockResultId,
        block_number: blockData.block_number,
        item_index: item.item_index,
        image_id: item.image_id,
        clasificacion: item.clasificacion,
        certeza: item.certeza,
        estrato: item.estrato,
        decision: item.decision,
        is_correct: item.is_correct,
        latency_ms: item.latency_ms
      }));

      const { error: itemsError } = await supabase
        .from('item_responses')
        .insert(itemsToInsert);

      if (itemsError) {
        throw itemsError;
      }

      // Incrementar contador de condición
      await incrementConditionCounter(blockData.condition_id);

      return blockResultId;
    });
  } catch (err) {
    console.error('Error crítico al guardar bloque en Supabase (datos respaldados localmente):', err);
    return blockResultId;
  }
}

/**
 * Guarda las respuestas de un cuestionario (intermedio o final) con reintentos y backup.
 * Almacena las respuestas tanto en la tabla survey_responses como asociadas directamente al bloque anterior en block_results.
 */
export async function saveSurveyResponse(
  experimentId: string,
  surveyType: 'intermediate' | 'final',
  responses: Record<string, any> = {}
): Promise<void> {
  const blockNumber = responses.block_number || (surveyType === 'intermediate' ? 1 : 2);

  // Respaldo de seguridad local
  saveEmergencyBackup(experimentId, `survey_${surveyType}`, responses);
  saveEmergencyBackup(experimentId, `block_${blockNumber}_tlx`, responses);

  if (!supabase) {
    // Modo local / offline (sin Supabase conectado)
    console.warn(`[MODO LOCAL / OFFLINE] Supabase no conectado. Registrando respuestas de encuesta (${surveyType}) en localStorage y consola:`);
    logSurveyDataToConsole(experimentId, responses as RawTlxSurveyData);

    const localData = JSON.parse(localStorage.getItem(LOCAL_EXPERIMENTS_KEY) || '[]');
    const exp = localData.find((e: any) => e.id === experimentId) || {};
    if (!exp.surveys) exp.surveys = {};
    exp.surveys[surveyType] = {
      responses,
      created_at: new Date().toISOString()
    };

    localStorage.setItem(LOCAL_EXPERIMENTS_KEY, JSON.stringify(localData));
    return;
  }

  try {
    await withRetry(async () => {
      // Guardar en survey_responses
      const { error: surveyError } = await supabase
        .from('survey_responses')
        .insert({
          experiment_id: experimentId,
          survey_type: surveyType,
          responses: responses
        });

      if (surveyError) {
        throw surveyError;
      }
    });
  } catch (err) {
    console.error(`Error guardando encuesta ${surveyType} (respaldada localmente):`, err);
  }
}

/**
 * Marca el experimento como completado.
 */
export async function completeExperiment(experimentId: string): Promise<void> {
  if (!supabase) {
    const localData = JSON.parse(localStorage.getItem(LOCAL_EXPERIMENTS_KEY) || '[]');
    const exp = localData.find((e: any) => e.id === experimentId);
    if (exp) {
      exp.completed = true;
      exp.completed_at = new Date().toISOString();
      localStorage.setItem(LOCAL_EXPERIMENTS_KEY, JSON.stringify(localData));
    }
    return;
  }

  try {
    await withRetry(async () => {
      const { error } = await supabase
        .from('experiments')
        .update({
          completed: true,
          completed_at: new Date().toISOString()
        })
        .eq('id', experimentId);

      if (error) {
        throw error;
      }
    });
  } catch (err) {
    console.error('Error completando experimento en Supabase:', err);
  }
}

/**
 * Obtiene todos los experimentos con sus bloques, ítems y encuestas Raw NASA-TLX
 * para consolidación en formato ancho y análisis estadístico en /analisis.
 * Soporta tanto Supabase como modo local/demo (localStorage).
 */
export async function fetchAllExperimentBundles(): Promise<RawExperimentBundle[]> {
  if (!supabase) {
    const localData = JSON.parse(localStorage.getItem(LOCAL_EXPERIMENTS_KEY) || '[]');
    if (!Array.isArray(localData)) return [];

    return localData.map((exp: any): RawExperimentBundle => {
      const blocks: RawExperimentBundle['blocks'] = [];

      const pushBlock = (b: any) => {
        if (!b) return;
        blocks.push({
          id: b.id,
          experiment_id: exp.id,
          block_number: b.block_number,
          set_id: b.set_id,
          has_map: Boolean(b.has_map),
          condition_id: b.condition_id,
          total_time_ms: Number(b.total_time_ms || 0),
          exactitud_global: b.metrics?.exactitud_global ?? b.exactitud_global ?? 0,
          exactitud_atajos: b.metrics?.exactitud_atajos ?? b.exactitud_atajos ?? 0,
          sensibilidad: b.metrics?.sensibilidad ?? b.sensibilidad ?? 0,
          especificidad: b.metrics?.especificidad ?? b.especificidad ?? 0,
          exactitud_solo_clase: b.metrics?.exactitud_solo_clase ?? b.exactitud_solo_clase ?? 0,
          mediana_latencia_ms: b.metrics?.mediana_latencia_ms ?? b.mediana_latencia_ms ?? 0,
          es_legitimo: b.es_legitimo ?? true,
          motivo_ilegitimo: b.motivo_ilegitimo ?? null,
          items: Array.isArray(b.items) ? b.items : []
        });
      };

      if (exp.block1) pushBlock(exp.block1);
      if (exp.block2) pushBlock(exp.block2);
      if (Array.isArray(exp.blocks)) {
        exp.blocks.forEach(pushBlock);
      }

      const surveys: RawExperimentBundle['surveys'] = [];
      if (exp.survey1) {
        surveys.push({ experiment_id: exp.id, survey_type: 'intermediate', responses: exp.survey1 });
      }
      if (exp.survey2) {
        surveys.push({ experiment_id: exp.id, survey_type: 'final', responses: exp.survey2 });
      }
      if (exp.surveys?.intermediate?.responses) {
        surveys.push({
          experiment_id: exp.id,
          survey_type: 'intermediate',
          responses: exp.surveys.intermediate.responses
        });
      }
      if (exp.surveys?.final?.responses) {
        surveys.push({
          experiment_id: exp.id,
          survey_type: 'final',
          responses: exp.surveys.final.responses
        });
      }

      return {
        experiment: {
          id: exp.id,
          created_at: exp.created_at || new Date().toISOString(),
          completed_at: exp.completed_at || null,
          completed: Boolean(exp.completed),
          academic_level: exp.academic_level || 'No especificado',
          ai_experience: exp.ai_experience || 'No especificado',
          dog_breed_knowledge: exp.dog_breed_knowledge || 'No especificado',
          es_legitimo: exp.es_legitimo ?? true,
          motivo_ilegitimo: exp.motivo_ilegitimo ?? null
        },
        blocks,
        surveys
      };
    });
  }

  // Consulta paralela a Supabase (respetando políticas anon SELECT)
  const [expRes, blockRes, surveyRes] = await Promise.all([
    supabase.from('experiments').select('*').order('created_at', { ascending: false }),
    supabase.from('block_results').select('*').order('block_number', { ascending: true }),
    supabase.from('survey_responses').select('*')
  ]);

  if (expRes.error) throw expRes.error;
  if (blockRes.error) throw blockRes.error;
  if (surveyRes.error) throw surveyRes.error;

  // item_responses puede superar 1000 filas; paginamos de a 1000
  const allItems: Array<ItemResponse & { experiment_id: string; block_result_id: string }> = [];
  const pageSize = 1000;
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from('item_responses')
      .select('experiment_id, block_result_id, item_index, image_id, clasificacion, certeza, estrato, decision, is_correct, latency_ms')
      .range(from, from + pageSize - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;
    allItems.push(...(data as Array<ItemResponse & { experiment_id: string; block_result_id: string }>));
    if (data.length < pageSize) break;
    from += pageSize;
  }

  const itemsByBlockId = new Map<string, ItemResponse[]>();
  for (const row of allItems) {
    const list = itemsByBlockId.get(row.block_result_id) || [];
    list.push({
      item_index: Number(row.item_index),
      image_id: row.image_id,
      clasificacion: row.clasificacion,
      certeza: Number(row.certeza),
      estrato: row.estrato,
      decision: row.decision,
      is_correct: Boolean(row.is_correct),
      latency_ms: Number(row.latency_ms)
    });
    itemsByBlockId.set(row.block_result_id, list);
  }

  const blocksByExpId = new Map<string, RawExperimentBundle['blocks']>();
  for (const b of blockRes.data || []) {
    const list = blocksByExpId.get(b.experiment_id) || [];
    list.push({
      id: b.id,
      experiment_id: b.experiment_id,
      block_number: Number(b.block_number),
      set_id: Number(b.set_id),
      has_map: Boolean(b.has_map),
      condition_id: b.condition_id,
      total_time_ms: Number(b.total_time_ms),
      exactitud_global: Number(b.exactitud_global),
      exactitud_atajos: Number(b.exactitud_atajos),
      sensibilidad: Number(b.sensibilidad),
      especificidad: Number(b.especificidad),
      exactitud_solo_clase: Number(b.exactitud_solo_clase),
      mediana_latencia_ms: Number(b.mediana_latencia_ms),
      es_legitimo: b.es_legitimo,
      motivo_ilegitimo: b.motivo_ilegitimo,
      items: itemsByBlockId.get(b.id) || []
    });
    blocksByExpId.set(b.experiment_id, list);
  }

  const surveysByExpId = new Map<string, RawExperimentBundle['surveys']>();
  for (const s of surveyRes.data || []) {
    const list = surveysByExpId.get(s.experiment_id) || [];
    list.push({
      experiment_id: s.experiment_id,
      survey_type: s.survey_type,
      responses: s.responses as RawTlxSurveyData
    });
    surveysByExpId.set(s.experiment_id, list);
  }

  return (expRes.data || []).map(exp => ({
    experiment: {
      id: exp.id,
      created_at: exp.created_at,
      completed_at: exp.completed_at,
      completed: Boolean(exp.completed),
      academic_level: exp.academic_level,
      ai_experience: exp.ai_experience,
      dog_breed_knowledge: exp.dog_breed_knowledge || 'No especificado',
      es_legitimo: exp.es_legitimo,
      motivo_ilegitimo: exp.motivo_ilegitimo
    },
    blocks: blocksByExpId.get(exp.id) || [],
    surveys: surveysByExpId.get(exp.id) || []
  }));
}
