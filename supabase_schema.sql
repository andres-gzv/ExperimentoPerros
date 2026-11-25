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
  completed BOOLEAN DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  es_legitimo BOOLEAN DEFAULT TRUE,
  motivo_ilegitimo TEXT
);

-- Migración segura para columnas de auditoría/calidad en experiments
ALTER TABLE experiments ADD COLUMN IF NOT EXISTS es_legitimo BOOLEAN DEFAULT TRUE;
ALTER TABLE experiments ADD COLUMN IF NOT EXISTS motivo_ilegitimo TEXT;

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
ALTER TABLE experiments ENABLE ROW LEVEL SECURITY;
ALTER TABLE block_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE item_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE survey_responses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow anon select counters" ON block_condition_counters
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Allow anon update counters" ON block_condition_counters
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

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
