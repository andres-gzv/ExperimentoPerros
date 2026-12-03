export type AcademicLevel = 
  | 'Pregrado (1°–3° año)'
  | 'Pregrado (4°–5°+ año)'
  | 'Postgrado (Magíster o Doctorado)';

export type AIExperience = 
  | 'Nula'
  | 'Básica (cursos introductorios)'
  | 'Intermedia-Avanzada (proyectos o investigación)';

export type DogBreedKnowledge = 
  | 'Apenas reconozco razas comunes'
  | 'Reconozco varias razas habituales'
  | 'Conozco y puedo distinguir muchas razas';

export type ConditionId = 
  | 'set1_con_mapa'
  | 'set1_sin_mapa'
  | 'set2_con_mapa'
  | 'set2_sin_mapa';

export type Stratum = 'cr_mr' | 'cr_mw' | 'cw_mr' | 'cw_mw';

export interface ImageItemConfig {
  id: string;
  clasificacion: string;
  certeza: number;
  estrato: Stratum;
  imageUrl: string;
  mapUrl: string;
  refUrl: string;
}

export interface ItemResponse {
  item_index: number; // 1 to 30
  image_id: string;
  clasificacion: string;
  certeza: number;
  estrato: Stratum;
  decision: 'Aceptar' | 'Rechazar';
  is_correct: boolean;
  latency_ms: number;
}

export interface StratumMetrics {
  estrato: Stratum;
  total_items: number;
  correct_count: number;
  accepted_count: number;
  rejected_count: number;
  tasa_acierto: number;
  mediana_latencia_ms: number;
  promedio_latencia_ms: number;
}

export interface BlockMetrics {
  exactitud_global: number;
  exactitud_atajos: number;
  sensibilidad: number;
  especificidad: number;
  exactitud_solo_clase: number;
  mediana_latencia_ms: number;
  por_estrato?: Record<Stratum, StratumMetrics>;
}

export interface RawTlxSurveyData {
  demanda_mental: number;
  demanda_fisica: number;
  demanda_temporal: number;
  rendimiento: number;
  rendimiento_invertido: number;
  esfuerzo: number;
  nivel_frustracion: number;
  raw_tlx_score: number;
  comments?: string;
  survey_type: 'intermediate' | 'final';
  block_number: 1 | 2;
  condition_id?: ConditionId;
  submitted_at: string;
}

export interface BlockResultData {
  block_number: 1 | 2;
  set_id: 1 | 2;
  has_map: boolean;
  condition_id: ConditionId;
  total_time_ms: number;
  metrics: BlockMetrics;
  items: ItemResponse[];
  es_legitimo?: boolean;
  motivo_ilegitimo?: string | null;
}

export interface ExperimentSession {
  experimentId: string;
  academicLevel: AcademicLevel;
  aiExperience: AIExperience;
  dogBreedKnowledge: DogBreedKnowledge;
  block1Condition: ConditionId;
  block2Condition: ConditionId;
  block1Result?: BlockResultData;
  block2Result?: BlockResultData;
  survey1Result?: RawTlxSurveyData;
  survey2Result?: RawTlxSurveyData;
}

export type AppStep = 
  | 'welcome'
  | 'consent'
  | 'profile'
  | 'block1_intro'
  | 'block1_eval'
  | 'survey1'
  | 'block2_intro'
  | 'block2_eval'
  | 'survey2'
  | 'finished';

export type ExperimentSequence = 'sin_mapa->con_mapa' | 'con_mapa->sin_mapa' | 'incompleto';
export type ExactSequenceCode = 'S1' | 'S2' | 'S3' | 'S4' | 'incompleto';

export interface ConsolidatedBlockData {
  block_result_id?: string;
  block_number: 1 | 2;
  set_id: 1 | 2;
  has_map: boolean;
  condition_id: ConditionId;
  total_time_ms: number;
  metrics: BlockMetrics & { por_estrato: Record<Stratum, StratumMetrics> };
  es_legitimo: boolean;
  motivo_ilegitimo: string | null;
  tlx: RawTlxSurveyData | null;
}

export interface StratumDelta {
  estrato: Stratum;
  delta_tasa_acierto: number | null;
  delta_mediana_latencia_ms: number | null;
  delta_promedio_latencia_ms: number | null;
}

export interface PairedDifferences {
  delta_exactitud_global: number | null;
  delta_exactitud_atajos: number | null;
  delta_sensibilidad: number | null;
  delta_especificidad: number | null;
  delta_exactitud_solo_clase: number | null;
  delta_mediana_latencia_ms: number | null;
  delta_total_time_ms: number | null;
  delta_cr_mw_espurio: number | null;
  delta_raw_tlx_score: number | null;
  delta_demanda_mental: number | null;
  delta_demanda_fisica: number | null;
  delta_demanda_temporal: number | null;
  delta_rendimiento_invertido: number | null;
  delta_esfuerzo: number | null;
  delta_nivel_frustracion: number | null;
  por_estrato: Record<Stratum, StratumDelta>;
}

export interface WideExperimentRow {
  experiment_id: string;
  created_at: string;
  completed_at: string | null;
  completed: boolean;
  academic_level: AcademicLevel | string;
  ai_experience: AIExperience | string;
  dog_breed_knowledge: DogBreedKnowledge | string;
  es_legitimo: boolean;
  motivo_ilegitimo: string | null;
  secuencia: ExperimentSequence;
  secuencia_exacta: ExactSequenceCode;
  has_block_A: boolean;
  has_block_B: boolean;
  has_survey_A: boolean;
  has_survey_B: boolean;
  is_paired_complete: boolean;
  is_full_complete: boolean;
  block_A: ConsolidatedBlockData | null;
  block_B: ConsolidatedBlockData | null;
  deltas: PairedDifferences;
}

export interface RawExperimentBundle {
  experiment: {
    id: string;
    created_at: string;
    completed_at: string | null;
    completed: boolean;
    academic_level: string;
    ai_experience: string;
    dog_breed_knowledge: string;
    es_legitimo: boolean | null;
    motivo_ilegitimo: string | null;
  };
  blocks: Array<{
    id?: string;
    experiment_id: string;
    block_number: number;
    set_id: number;
    has_map: boolean;
    condition_id: ConditionId;
    total_time_ms: number;
    exactitud_global: number;
    exactitud_atajos: number;
    sensibilidad: number;
    especificidad: number;
    exactitud_solo_clase: number;
    mediana_latencia_ms: number;
    es_legitimo: boolean | null;
    motivo_ilegitimo: string | null;
    items: ItemResponse[];
  }>;
  surveys: Array<{
    experiment_id: string;
    survey_type: 'intermediate' | 'final';
    responses: RawTlxSurveyData;
  }>;
}
