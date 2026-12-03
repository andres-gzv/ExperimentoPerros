-- ========================================================
-- Schema Optimizado para Experimento: Validación de clasificadores de imágenes
-- Escuela de Ingeniería Informática - Universidad de Valparaíso
-- ========================================================

-- 1. Tabla de contadores de condiciones para balanceo (Latin Square)
CREATE TABLE IF NOT EXISTS block_condition_counters (
  id TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Inicializar las 4 condiciones en 0 si no existen
INSERT INTO block_condition_counters (id, count) VALUES
  ('set1_con_mapa', 0),
  ('set1_sin_mapa', 0),
  ('set2_con_mapa', 0),
  ('set2_sin_mapa', 0)
ON CONFLICT (id) DO NOTHING;

-- 2. Tabla de experimentos (participantes y caracterización)
CREATE TABLE IF NOT EXISTS experiments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  academic_level TEXT NOT NULL,
  ai_experience TEXT NOT NULL,
  dog_breed_knowledge TEXT NOT NULL DEFAULT 'No especificado',
  completed BOOLEAN DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  es_legitimo BOOLEAN DEFAULT TRUE,
  motivo_ilegitimo TEXT
);

-- Migración segura para columnas de auditoría/calidad y perfilamiento en experiments
ALTER TABLE experiments ADD COLUMN IF NOT EXISTS dog_breed_knowledge TEXT DEFAULT 'No especificado';
ALTER TABLE experiments ADD COLUMN IF NOT EXISTS es_legitimo BOOLEAN DEFAULT TRUE;
ALTER TABLE experiments ADD COLUMN IF NOT EXISTS motivo_ilegitimo TEXT;

-- 2b. Tabla de experimentos pendientes (reserva temporal de estrato con ventana de 35 minutos)
CREATE TABLE IF NOT EXISTS pending_experiments (
  experiment_id UUID PRIMARY KEY,
  condition_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Tabla de resultados de bloques y métricas calculadas
CREATE TABLE IF NOT EXISTS block_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  experiment_id UUID NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
  block_number INTEGER NOT NULL, -- 1 o 2
  set_id INTEGER NOT NULL, -- 1 o 2
  has_map BOOLEAN NOT NULL,
  condition_id TEXT NOT NULL,
  total_time_ms BIGINT NOT NULL,
  exactitud_global NUMERIC(5,2) NOT NULL,
  exactitud_atajos NUMERIC(5,2) NOT NULL,
  sensibilidad NUMERIC(5,2) NOT NULL,
  especificidad NUMERIC(5,2) NOT NULL,
  exactitud_solo_clase NUMERIC(5,2) NOT NULL,
  mediana_latencia_ms NUMERIC(10,2) NOT NULL,
  es_legitimo BOOLEAN DEFAULT TRUE,
  motivo_ilegitimo TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Migración segura para columnas de auditoría/calidad en block_results
ALTER TABLE block_results ADD COLUMN IF NOT EXISTS es_legitimo BOOLEAN DEFAULT TRUE;
ALTER TABLE block_results ADD COLUMN IF NOT EXISTS motivo_ilegitimo TEXT;

-- Si la tabla ya existía previamente con columnas TLX, removerlas (TLX se almacena únicamente en survey_responses)
ALTER TABLE block_results DROP COLUMN IF EXISTS raw_tlx_score;
ALTER TABLE block_results DROP COLUMN IF EXISTS tlx_responses;

-- 4. Tabla de respuestas detalladas por ítem / imagen
CREATE TABLE IF NOT EXISTS item_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  experiment_id UUID NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
  block_result_id UUID NOT NULL REFERENCES block_results(id) ON DELETE CASCADE,
  block_number INTEGER NOT NULL,
  item_index INTEGER NOT NULL, -- 1 a 30
  image_id TEXT NOT NULL,
  clasificacion TEXT NOT NULL,
  certeza NUMERIC(5,2) NOT NULL,
  estrato TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('Aceptar', 'Rechazar')),
  is_correct BOOLEAN NOT NULL,
  latency_ms BIGINT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Tabla de encuestas (intermedia y final)
CREATE TABLE IF NOT EXISTS survey_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  experiment_id UUID NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
  survey_type TEXT NOT NULL CHECK (survey_type IN ('intermediate', 'final')),
  responses JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ========================================================
-- ÍNDICES DE RENDIMIENTO (Optimización de consultas y reportes)
-- ========================================================
CREATE INDEX IF NOT EXISTS idx_block_condition_counters_count 
  ON block_condition_counters(count);

CREATE INDEX IF NOT EXISTS idx_pending_experiments_created_at
  ON pending_experiments(created_at);

CREATE INDEX IF NOT EXISTS idx_block_results_experiment_id 
  ON block_results(experiment_id);

CREATE INDEX IF NOT EXISTS idx_block_results_condition 
  ON block_results(condition_id);

CREATE INDEX IF NOT EXISTS idx_item_responses_experiment_id 
  ON item_responses(experiment_id);

CREATE INDEX IF NOT EXISTS idx_item_responses_block_result_id 
  ON item_responses(block_result_id);

CREATE INDEX IF NOT EXISTS idx_item_responses_estrato 
  ON item_responses(estrato);

CREATE INDEX IF NOT EXISTS idx_survey_responses_experiment_id 
  ON survey_responses(experiment_id);

-- ========================================================
-- FUNCIONES RPC ATÓMICAS (Reducción de latencia de red)
-- ========================================================

-- 1. Obtener la condición menos probada con desempate aleatorio atómico
CREATE OR REPLACE FUNCTION get_least_tested_condition()
RETURNS TEXT AS $$
DECLARE
  v_condition TEXT;
BEGIN
  SELECT id INTO v_condition
  FROM block_condition_counters
  WHERE count = (SELECT MIN(count) FROM block_condition_counters)
  ORDER BY random()
  LIMIT 1;

  RETURN v_condition;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 1b. Limpiar corridas pendientes expiradas (> 35 minutos), descontar sus estratos,
--     asignar el estrato menos evaluado, incrementar su contador en 1 y registrar en pending_experiments
--     (Todo en 1 sola llamada atómica RPC)
CREATE OR REPLACE FUNCTION claim_next_condition(p_experiment_id UUID)
RETURNS TEXT AS $$
DECLARE
  v_condition TEXT;
BEGIN
  -- 1. Eliminar corridas pendientes con más de 35 minutos de antigüedad y descontar 1 por cada una
  WITH expired AS (
    DELETE FROM pending_experiments
    WHERE created_at < NOW() - INTERVAL '35 minutes'
    RETURNING condition_id
  ),
  expired_counts AS (
    SELECT condition_id, COUNT(*)::INT AS qty
    FROM expired
    GROUP BY condition_id
  )
  UPDATE block_condition_counters bcc
  SET count = GREATEST(0, bcc.count - ec.qty),
      updated_at = NOW()
  FROM expired_counts ec
  WHERE bcc.id = ec.condition_id;

  -- 2. Seleccionar la condición con menor conteo actual (desempate aleatorio)
  SELECT id INTO v_condition
  FROM block_condition_counters
  WHERE count = (SELECT MIN(count) FROM block_condition_counters)
  ORDER BY random()
  LIMIT 1;

  -- 3. Incrementar inmediatamente en 1 el contador de la condición asignada
  UPDATE block_condition_counters
  SET count = count + 1,
      updated_at = NOW()
  WHERE id = v_condition;

  -- 4. Registrar el ID en la tabla de pendientes
  INSERT INTO pending_experiments (experiment_id, condition_id, created_at)
  VALUES (p_experiment_id, v_condition, NOW())
  ON CONFLICT (experiment_id) DO NOTHING;

  RETURN v_condition;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 1c. Resolver experimento pendiente al completarse satisfactoriamente:
--     Elimina el ID de pending_experiments. Si ya había expirado (>35 min) y fue descontado,
--     re-incrementa el contador para que el conteo final siga reflejando la corrida completada.
CREATE OR REPLACE FUNCTION resolve_pending_experiment(p_experiment_id UUID, p_condition_id TEXT)
RETURNS VOID AS $$
DECLARE
  v_deleted_id UUID;
BEGIN
  DELETE FROM pending_experiments
  WHERE experiment_id = p_experiment_id
  RETURNING experiment_id INTO v_deleted_id;

  IF v_deleted_id IS NULL THEN
    UPDATE block_condition_counters
    SET count = count + 1,
        updated_at = NOW()
    WHERE id = p_condition_id;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 2. Incrementar contador de condición
CREATE OR REPLACE FUNCTION increment_condition_counter(p_condition_id TEXT)
RETURNS VOID AS $$
BEGIN
  UPDATE block_condition_counters
  SET count = count + 1, updated_at = NOW()
  WHERE id = p_condition_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. Transacción atómica completa: Inserta block_result, los 30 ítems e incrementa contador en 1 solo viaje de red
CREATE OR REPLACE FUNCTION save_full_block_data(
  p_block_id UUID,
  p_experiment_id UUID,
  p_block_number INT,
  p_set_id INT,
  p_has_map BOOLEAN,
  p_condition_id TEXT,
  p_total_time_ms BIGINT,
  p_exactitud_global NUMERIC,
  p_exactitud_atajos NUMERIC,
  p_sensibilidad NUMERIC,
  p_especificidad NUMERIC,
  p_exactitud_solo_clase NUMERIC,
  p_mediana_latencia_ms NUMERIC,
  p_items JSONB
)
RETURNS UUID AS $$
BEGIN
  -- Insertar bloque
  INSERT INTO block_results (
    id, experiment_id, block_number, set_id, has_map, condition_id,
    total_time_ms, exactitud_global, exactitud_atajos, sensibilidad,
    especificidad, exactitud_solo_clase, mediana_latencia_ms
  ) VALUES (
    p_block_id, p_experiment_id, p_block_number, p_set_id, p_has_map, p_condition_id,
    p_total_time_ms, p_exactitud_global, p_exactitud_atajos, p_sensibilidad,
    p_especificidad, p_exactitud_solo_clase, p_mediana_latencia_ms
  );

  -- Insertar ítems en bloque mediante jsonb_to_recordset
  INSERT INTO item_responses (
    experiment_id, block_result_id, block_number, item_index,
    image_id, clasificacion, certeza, estrato, decision,
    is_correct, latency_ms
  )
  SELECT
    p_experiment_id,
    p_block_id,
    p_block_number,
    (x->>'item_index')::INT,
    x->>'image_id',
    x->>'clasificacion',
    (x->>'certeza')::NUMERIC,
    x->>'estrato',
    x->>'decision',
    (x->>'is_correct')::BOOLEAN,
    (x->>'latency_ms')::BIGINT
  FROM jsonb_array_elements(p_items) AS x;

  -- Incrementar contador de condición
  UPDATE block_condition_counters
  SET count = count + 1, updated_at = NOW()
  WHERE id = p_condition_id;

  RETURN p_block_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ========================================================
-- POLÍTICAS DE SEGURIDAD RLS (Row Level Security)
-- ========================================================
ALTER TABLE block_condition_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE pending_experiments ENABLE ROW LEVEL SECURITY;
ALTER TABLE experiments ENABLE ROW LEVEL SECURITY;
ALTER TABLE block_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE item_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE survey_responses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow anon select counters" ON block_condition_counters
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Allow anon update counters" ON block_condition_counters
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Allow anon select pending" ON pending_experiments
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Allow anon insert pending" ON pending_experiments
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow anon delete pending" ON pending_experiments
  FOR DELETE TO anon, authenticated USING (true);

CREATE POLICY "Allow anon insert experiments" ON experiments
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow anon select experiments" ON experiments
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Allow anon update experiments" ON experiments
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Allow anon insert block_results" ON block_results
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow anon select block_results" ON block_results
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "Allow anon insert item_responses" ON item_responses
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow anon select item_responses" ON item_responses
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "Allow anon insert survey_responses" ON survey_responses
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow anon select survey_responses" ON survey_responses
  FOR SELECT TO anon, authenticated USING (true);

-- ========================================================
-- VISTA DE ANÁLISIS CIENTÍFICO (Para exportar datos consolidados)
-- ========================================================
CREATE OR REPLACE VIEW v_experimentos_consolidados AS
SELECT 
  e.id AS experiment_id,
  e.created_at AS fecha_inicio,
  e.academic_level,
  e.ai_experience,
  e.dog_breed_knowledge,
  e.completed,
  e.es_legitimo AS exp_es_legitimo,
  e.motivo_ilegitimo AS exp_motivo_ilegitimo,
  b.block_number,
  b.set_id,
  b.has_map,
  b.condition_id,
  b.total_time_ms,
  b.exactitud_global,
  b.exactitud_atajos,
  b.sensibilidad,
  b.especificidad,
  b.exactitud_solo_clase,
  b.mediana_latencia_ms,
  b.es_legitimo AS bloque_es_legitimo,
  b.motivo_ilegitimo AS bloque_motivo_ilegitimo
FROM experiments e
LEFT JOIN block_results b ON e.id = b.experiment_id
ORDER BY e.created_at DESC, b.block_number ASC;

-- ========================================================
-- VISTA DE MÉTRICAS POR ESTRATO (cr_mr, cr_mw, cw_mr, cw_mw)
-- ========================================================
CREATE OR REPLACE VIEW v_metricas_por_estrato AS
SELECT
  ir.experiment_id,
  ir.block_result_id,
  ir.block_number,
  br.has_map,
  br.condition_id,
  ir.estrato,
  COUNT(*)::INT AS total_items,
  COUNT(*) FILTER (WHERE ir.is_correct)::INT AS correct_count,
  COUNT(*) FILTER (WHERE ir.decision = 'Aceptar')::INT AS accepted_count,
  COUNT(*) FILTER (WHERE ir.decision = 'Rechazar')::INT AS rejected_count,
  ROUND((COUNT(*) FILTER (WHERE ir.is_correct)::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 2) AS tasa_acierto,
  ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY ir.latency_ms)::NUMERIC, 2) AS mediana_latencia_ms,
  ROUND(AVG(ir.latency_ms)::NUMERIC, 2) AS promedio_latencia_ms
FROM item_responses ir
JOIN block_results br ON br.id = ir.block_result_id
GROUP BY ir.experiment_id, ir.block_result_id, ir.block_number, br.has_map, br.condition_id, ir.estrato;

-- ========================================================
-- VISTA CONSOLIDADA EN FORMATO ANCHO (1 fila por participante)
-- Con mapa Grad-CAM vs. Sin mapa + Diferencias (Con mapa - Sin mapa)
-- ========================================================
CREATE OR REPLACE VIEW v_experimentos_ancho AS
WITH block_sin_mapa AS (
  SELECT DISTINCT ON (experiment_id) *
  FROM block_results
  WHERE has_map = FALSE
  ORDER BY experiment_id, block_number ASC, created_at DESC
),
block_con_mapa AS (
  SELECT DISTINCT ON (experiment_id) *
  FROM block_results
  WHERE has_map = TRUE
  ORDER BY experiment_id, block_number ASC, created_at DESC
),
strata_pivot AS (
  SELECT
    experiment_id,
    -- Sin mapa (has_map = FALSE)
    MAX(tasa_acierto) FILTER (WHERE has_map = FALSE AND estrato = 'cr_mr') AS sin_mapa_cr_mr_tasa_acierto,
    MAX(mediana_latencia_ms) FILTER (WHERE has_map = FALSE AND estrato = 'cr_mr') AS sin_mapa_cr_mr_mediana_ms,
    MAX(promedio_latencia_ms) FILTER (WHERE has_map = FALSE AND estrato = 'cr_mr') AS sin_mapa_cr_mr_promedio_ms,
    MAX(tasa_acierto) FILTER (WHERE has_map = FALSE AND estrato = 'cr_mw') AS sin_mapa_cr_mw_tasa_acierto,
    MAX(mediana_latencia_ms) FILTER (WHERE has_map = FALSE AND estrato = 'cr_mw') AS sin_mapa_cr_mw_mediana_ms,
    MAX(promedio_latencia_ms) FILTER (WHERE has_map = FALSE AND estrato = 'cr_mw') AS sin_mapa_cr_mw_promedio_ms,
    MAX(ROUND((accepted_count::NUMERIC / NULLIF(total_items, 0)) * 100, 2)) FILTER (WHERE has_map = FALSE AND estrato = 'cr_mw') AS sin_mapa_cr_mw_espurio,
    MAX(tasa_acierto) FILTER (WHERE has_map = FALSE AND estrato = 'cw_mr') AS sin_mapa_cw_mr_tasa_acierto,
    MAX(mediana_latencia_ms) FILTER (WHERE has_map = FALSE AND estrato = 'cw_mr') AS sin_mapa_cw_mr_mediana_ms,
    MAX(promedio_latencia_ms) FILTER (WHERE has_map = FALSE AND estrato = 'cw_mr') AS sin_mapa_cw_mr_promedio_ms,
    MAX(tasa_acierto) FILTER (WHERE has_map = FALSE AND estrato = 'cw_mw') AS sin_mapa_cw_mw_tasa_acierto,
    MAX(mediana_latencia_ms) FILTER (WHERE has_map = FALSE AND estrato = 'cw_mw') AS sin_mapa_cw_mw_mediana_ms,
    MAX(promedio_latencia_ms) FILTER (WHERE has_map = FALSE AND estrato = 'cw_mw') AS sin_mapa_cw_mw_promedio_ms,
    -- Con mapa Grad-CAM (has_map = TRUE)
    MAX(tasa_acierto) FILTER (WHERE has_map = TRUE AND estrato = 'cr_mr') AS con_mapa_cr_mr_tasa_acierto,
    MAX(mediana_latencia_ms) FILTER (WHERE has_map = TRUE AND estrato = 'cr_mr') AS con_mapa_cr_mr_mediana_ms,
    MAX(promedio_latencia_ms) FILTER (WHERE has_map = TRUE AND estrato = 'cr_mr') AS con_mapa_cr_mr_promedio_ms,
    MAX(tasa_acierto) FILTER (WHERE has_map = TRUE AND estrato = 'cr_mw') AS con_mapa_cr_mw_tasa_acierto,
    MAX(mediana_latencia_ms) FILTER (WHERE has_map = TRUE AND estrato = 'cr_mw') AS con_mapa_cr_mw_mediana_ms,
    MAX(promedio_latencia_ms) FILTER (WHERE has_map = TRUE AND estrato = 'cr_mw') AS con_mapa_cr_mw_promedio_ms,
    MAX(ROUND((accepted_count::NUMERIC / NULLIF(total_items, 0)) * 100, 2)) FILTER (WHERE has_map = TRUE AND estrato = 'cr_mw') AS con_mapa_cr_mw_espurio,
    MAX(tasa_acierto) FILTER (WHERE has_map = TRUE AND estrato = 'cw_mr') AS con_mapa_cw_mr_tasa_acierto,
    MAX(mediana_latencia_ms) FILTER (WHERE has_map = TRUE AND estrato = 'cw_mr') AS con_mapa_cw_mr_mediana_ms,
    MAX(promedio_latencia_ms) FILTER (WHERE has_map = TRUE AND estrato = 'cw_mr') AS con_mapa_cw_mr_promedio_ms,
    MAX(tasa_acierto) FILTER (WHERE has_map = TRUE AND estrato = 'cw_mw') AS con_mapa_cw_mw_tasa_acierto,
    MAX(mediana_latencia_ms) FILTER (WHERE has_map = TRUE AND estrato = 'cw_mw') AS con_mapa_cw_mw_mediana_ms,
    MAX(promedio_latencia_ms) FILTER (WHERE has_map = TRUE AND estrato = 'cw_mw') AS con_mapa_cw_mw_promedio_ms
  FROM v_metricas_por_estrato
  GROUP BY experiment_id
),
surveys_by_block AS (
  SELECT
    experiment_id,
    COALESCE((responses->>'block_number')::INT, CASE WHEN survey_type = 'intermediate' THEN 1 ELSE 2 END) AS block_number,
    (responses->>'raw_tlx_score')::NUMERIC(5,2) AS raw_tlx_score,
    (responses->>'demanda_mental')::NUMERIC(5,2) AS demanda_mental,
    (responses->>'demanda_fisica')::NUMERIC(5,2) AS demanda_fisica,
    (responses->>'demanda_temporal')::NUMERIC(5,2) AS demanda_temporal,
    (responses->>'rendimiento')::NUMERIC(5,2) AS rendimiento,
    (responses->>'rendimiento_invertido')::NUMERIC(5,2) AS rendimiento_invertido,
    (responses->>'esfuerzo')::NUMERIC(5,2) AS esfuerzo,
    (responses->>'nivel_frustracion')::NUMERIC(5,2) AS nivel_frustracion,
    responses->>'comments' AS comments
  FROM survey_responses
)
SELECT
  e.id AS experiment_id,
  e.created_at AS fecha_inicio,
  e.completed_at,
  e.completed,
  e.academic_level,
  e.ai_experience,
  e.dog_breed_knowledge,
  e.es_legitimo,
  e.motivo_ilegitimo,
  CASE
    WHEN bsm.id IS NOT NULL AND bcm.id IS NOT NULL AND bsm.block_number = 1 THEN 'sin_mapa->con_mapa'
    WHEN bsm.id IS NOT NULL AND bcm.id IS NOT NULL AND bcm.block_number = 1 THEN 'con_mapa->sin_mapa'
    ELSE 'incompleto'
  END AS secuencia,
  CASE
    WHEN bsm.id IS NOT NULL AND bcm.id IS NOT NULL AND bsm.block_number = 1 AND bsm.set_id = 1 THEN 'S1'
    WHEN bsm.id IS NOT NULL AND bcm.id IS NOT NULL AND bcm.block_number = 1 AND bcm.set_id = 1 THEN 'S2'
    WHEN bsm.id IS NOT NULL AND bcm.id IS NOT NULL AND bsm.block_number = 1 AND bsm.set_id = 2 THEN 'S3'
    WHEN bsm.id IS NOT NULL AND bcm.id IS NOT NULL AND bcm.block_number = 1 AND bcm.set_id = 2 THEN 'S4'
    ELSE 'incompleto'
  END AS secuencia_exacta,
  (bsm.id IS NOT NULL AND bcm.id IS NOT NULL) AS is_paired_complete,
  -- Bloque Sin Mapa
  bsm.block_number AS sin_mapa_block_number,
  bsm.set_id AS sin_mapa_set_id,
  bsm.condition_id AS sin_mapa_condition_id,
  bsm.total_time_ms AS sin_mapa_total_time_ms,
  bsm.exactitud_global AS sin_mapa_exactitud_global,
  bsm.exactitud_atajos AS sin_mapa_exactitud_atajos,
  bsm.sensibilidad AS sin_mapa_sensibilidad,
  bsm.especificidad AS sin_mapa_especificidad,
  bsm.exactitud_solo_clase AS sin_mapa_exactitud_solo_clase,
  bsm.mediana_latencia_ms AS sin_mapa_mediana_latencia_ms,
  sp.sin_mapa_cr_mr_tasa_acierto, sp.sin_mapa_cr_mr_mediana_ms, sp.sin_mapa_cr_mr_promedio_ms,
  sp.sin_mapa_cr_mw_tasa_acierto, sp.sin_mapa_cr_mw_mediana_ms, sp.sin_mapa_cr_mw_promedio_ms, sp.sin_mapa_cr_mw_espurio,
  sp.sin_mapa_cw_mr_tasa_acierto, sp.sin_mapa_cw_mr_mediana_ms, sp.sin_mapa_cw_mr_promedio_ms,
  sp.sin_mapa_cw_mw_tasa_acierto, sp.sin_mapa_cw_mw_mediana_ms, sp.sin_mapa_cw_mw_promedio_ms,
  ssm.raw_tlx_score AS sin_mapa_raw_tlx_score,
  ssm.demanda_mental AS sin_mapa_demanda_mental,
  ssm.demanda_fisica AS sin_mapa_demanda_fisica,
  ssm.demanda_temporal AS sin_mapa_demanda_temporal,
  ssm.rendimiento AS sin_mapa_rendimiento,
  ssm.rendimiento_invertido AS sin_mapa_rendimiento_invertido,
  ssm.esfuerzo AS sin_mapa_esfuerzo,
  ssm.nivel_frustracion AS sin_mapa_nivel_frustracion,
  -- Bloque Con Mapa Grad-CAM
  bcm.block_number AS con_mapa_block_number,
  bcm.set_id AS con_mapa_set_id,
  bcm.condition_id AS con_mapa_condition_id,
  bcm.total_time_ms AS con_mapa_total_time_ms,
  bcm.exactitud_global AS con_mapa_exactitud_global,
  bcm.exactitud_atajos AS con_mapa_exactitud_atajos,
  bcm.sensibilidad AS con_mapa_sensibilidad,
  bcm.especificidad AS con_mapa_especificidad,
  bcm.exactitud_solo_clase AS con_mapa_exactitud_solo_clase,
  bcm.mediana_latencia_ms AS con_mapa_mediana_latencia_ms,
  sp.con_mapa_cr_mr_tasa_acierto, sp.con_mapa_cr_mr_mediana_ms, sp.con_mapa_cr_mr_promedio_ms,
  sp.con_mapa_cr_mw_tasa_acierto, sp.con_mapa_cr_mw_mediana_ms, sp.con_mapa_cr_mw_promedio_ms, sp.con_mapa_cr_mw_espurio,
  sp.con_mapa_cw_mr_tasa_acierto, sp.con_mapa_cw_mr_mediana_ms, sp.con_mapa_cw_mr_promedio_ms,
  sp.con_mapa_cw_mw_tasa_acierto, sp.con_mapa_cw_mw_mediana_ms, sp.con_mapa_cw_mw_promedio_ms,
  scm.raw_tlx_score AS con_mapa_raw_tlx_score,
  scm.demanda_mental AS con_mapa_demanda_mental,
  scm.demanda_fisica AS con_mapa_demanda_fisica,
  scm.demanda_temporal AS con_mapa_demanda_temporal,
  scm.rendimiento AS con_mapa_rendimiento,
  scm.rendimiento_invertido AS con_mapa_rendimiento_invertido,
  scm.esfuerzo AS con_mapa_esfuerzo,
  scm.nivel_frustracion AS con_mapa_nivel_frustracion,
  -- Diferencias pareadas intra-sujeto (Con mapa - Sin mapa)
  (bcm.exactitud_global - bsm.exactitud_global) AS diff_con_vs_sin_exactitud_global,
  (bcm.exactitud_atajos - bsm.exactitud_atajos) AS diff_con_vs_sin_exactitud_atajos,
  (sp.con_mapa_cr_mw_espurio - sp.sin_mapa_cr_mw_espurio) AS diff_con_vs_sin_cr_mw_espurio,
  (bcm.sensibilidad - bsm.sensibilidad) AS diff_con_vs_sin_sensibilidad,
  (bcm.especificidad - bsm.especificidad) AS diff_con_vs_sin_especificidad,
  (bcm.exactitud_solo_clase - bsm.exactitud_solo_clase) AS diff_con_vs_sin_exactitud_solo_clase,
  (bcm.mediana_latencia_ms - bsm.mediana_latencia_ms) AS diff_con_vs_sin_mediana_latencia_ms,
  (bcm.total_time_ms - bsm.total_time_ms) AS diff_con_vs_sin_total_time_ms,
  (sp.con_mapa_cr_mr_tasa_acierto - sp.sin_mapa_cr_mr_tasa_acierto) AS diff_con_vs_sin_cr_mr_tasa_acierto,
  (sp.con_mapa_cr_mw_tasa_acierto - sp.sin_mapa_cr_mw_tasa_acierto) AS diff_con_vs_sin_cr_mw_tasa_acierto,
  (sp.con_mapa_cw_mr_tasa_acierto - sp.sin_mapa_cw_mr_tasa_acierto) AS diff_con_vs_sin_cw_mr_tasa_acierto,
  (sp.con_mapa_cw_mw_tasa_acierto - sp.sin_mapa_cw_mw_tasa_acierto) AS diff_con_vs_sin_cw_mw_tasa_acierto,
  (scm.raw_tlx_score - ssm.raw_tlx_score) AS diff_con_vs_sin_raw_tlx_score,
  (scm.demanda_mental - ssm.demanda_mental) AS diff_con_vs_sin_demanda_mental,
  (scm.demanda_fisica - ssm.demanda_fisica) AS diff_con_vs_sin_demanda_fisica,
  (scm.demanda_temporal - ssm.demanda_temporal) AS diff_con_vs_sin_demanda_temporal,
  (scm.rendimiento_invertido - ssm.rendimiento_invertido) AS diff_con_vs_sin_rendimiento_invertido,
  (scm.esfuerzo - ssm.esfuerzo) AS diff_con_vs_sin_esfuerzo,
  (scm.nivel_frustracion - ssm.nivel_frustracion) AS diff_con_vs_sin_nivel_frustracion
FROM experiments e
LEFT JOIN block_sin_mapa bsm ON bsm.experiment_id = e.id
LEFT JOIN block_con_mapa bcm ON bcm.experiment_id = e.id
LEFT JOIN strata_pivot sp ON sp.experiment_id = e.id
LEFT JOIN surveys_by_block ssm ON ssm.experiment_id = e.id AND ssm.block_number = bsm.block_number
LEFT JOIN surveys_by_block scm ON scm.experiment_id = e.id AND scm.block_number = bcm.block_number
ORDER BY e.created_at DESC;
