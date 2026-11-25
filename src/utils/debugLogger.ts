import { BlockResultData, RawTlxSurveyData } from '../types';

/**
 * Imprime en la consola del navegador todos los datos del bloque evaluado
 * que se envían y almacenan en la base de datos (tablas block_results e item_responses).
 * Formateado con console.log y console.table directos sin colapsar para máxima visibilidad.
 */
export function logBlockDataToConsole(experimentId: string, blockData: BlockResultData): void {
  const blockRow = {
    experiment_id: experimentId,
    block_number: blockData.block_number,
    set_id: blockData.set_id,
    has_map: blockData.has_map,
    condition_id: blockData.condition_id,
    total_time_ms: blockData.total_time_ms,
    exactitud_global: `${blockData.metrics.exactitud_global}%`,
    exactitud_atajos: `${blockData.metrics.exactitud_atajos}%`,
    sensibilidad: `${blockData.metrics.sensibilidad}%`,
    especificidad: `${blockData.metrics.especificidad}%`,
    exactitud_solo_clase: `${blockData.metrics.exactitud_solo_clase}%`,
    mediana_latencia_ms: `${blockData.metrics.mediana_latencia_ms} ms`
  };

  const itemsTable = blockData.items.map(item => ({
    '#': item.item_index,
    'Imagen ID': item.image_id,
    'Clasificación': item.clasificacion,
    'Certeza': `${item.certeza}%`,
    'Estrato': item.estrato,
    'Decisión': item.decision,
    'Acierto': item.is_correct ? '✅ Sí' : '❌ No',
    'Latencia': `${item.latency_ms} ms`
  }));

  console.log('\n%c================================================================', 'color: #3b82f6; font-weight: bold;');
  console.log(`%c📦 [BASE DE DATOS] DATOS A ALMACENAR: BLOQUE ${blockData.block_number} (${blockData.has_map ? 'CON MAPA' : 'SIN MAPA'})`, 'background: #1e3a8a; color: #ffffff; font-size: 13px; font-weight: bold; padding: 4px 8px; border-radius: 4px;');
  console.log(`%cExperiment ID: ${experimentId} | Condición: ${blockData.condition_id} | Total tiempo: ${blockData.total_time_ms} ms`, 'color: #1e40af; font-weight: bold;');
  console.log('%c----------------------------------------------------------------', 'color: #3b82f6;');
  
  console.log('%c1️⃣ FILA EN TABLA `block_results`:', 'color: #2563eb; font-weight: bold; font-size: 12px;');
  console.table([blockRow]);
  console.log('Objeto JSON block_results:', blockRow);

  console.log('%c----------------------------------------------------------------', 'color: #3b82f6;');
  console.log(`%c2️⃣ FILAS EN TABLA 'item_responses' (${blockData.items.length} imágenes evaluadas):`, 'color: #059669; font-weight: bold; font-size: 12px;');
  console.table(itemsTable);
  console.log('Array de ítems para item_responses:', blockData.items);

  console.log('%c----------------------------------------------------------------', 'color: #3b82f6;');
  console.log('%c3️⃣ PAYLOAD COMPLETO DEL BLOQUE (Guardado en LocalStorage / Backup de emergencia):', 'color: #475569; font-weight: bold;');
  console.log({
    experiment_id: experimentId,
    ...blockData
  });
  console.log('%c================================================================\n', 'color: #3b82f6; font-weight: bold;');
}

/**
 * Imprime en la consola del navegador los datos de la encuesta Raw TLX correspondientes
 * al bloque recién finalizado que se almacenan en survey_responses y block_results.
 */
export function logSurveyDataToConsole(experimentId: string, surveyData: RawTlxSurveyData): void {
  const surveyRow = {
    experiment_id: experimentId,
    survey_type: surveyData.survey_type,
    block_number: surveyData.block_number,
    condition_id: surveyData.condition_id,
    'RAW_TLX_FINAL': surveyData.raw_tlx_score,
    '🧠 Demanda Mental': surveyData.demanda_mental,
    '🏋️ Demanda Física': surveyData.demanda_fisica,
    '⏱️ Demanda Temporal': surveyData.demanda_temporal,
    '🎯 Rendimiento': surveyData.rendimiento,
    '🎯 (100 - Rendimiento)': surveyData.rendimiento_invertido,
    '⚡ Esfuerzo': surveyData.esfuerzo,
    '😣 Frustración': surveyData.nivel_frustracion,
    'Comentarios': surveyData.comments || '(Sin comentarios)'
  };

  console.log('\n%c================================================================', 'color: #8b5cf6; font-weight: bold;');
  console.log(`%c📝 [BASE DE DATOS] DATOS A ALMACENAR: CUESTIONARIO RAW TLX (BLOQUE ${surveyData.block_number})`, 'background: #5b21b6; color: #ffffff; font-size: 13px; font-weight: bold; padding: 4px 8px; border-radius: 4px;');
  console.log(`%cExperiment ID: ${experimentId} | Puntaje Raw TLX Promedio: ${surveyData.raw_tlx_score} / 100`, 'color: #6d28d9; font-weight: bold;');
  console.log('%c----------------------------------------------------------------', 'color: #8b5cf6;');

  console.log('%c1️⃣ FILA EN TABLA `survey_responses` (y vinculada a `block_results`):', 'color: #7c3aed; font-weight: bold; font-size: 12px;');
  console.table([surveyRow]);

  console.log('%c----------------------------------------------------------------', 'color: #8b5cf6;');
  console.log('%c2️⃣ PAYLOAD COMPLETO RAW TLX:', 'color: #475569; font-weight: bold;');
  console.log(surveyData);
  console.log('%c================================================================\n', 'color: #8b5cf6; font-weight: bold;');
}
