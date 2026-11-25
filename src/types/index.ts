export type AcademicLevel = 
  | 'Pregrado (1°–3° año)'
  | 'Pregrado (4°–5°+ año)'
  | 'Postgrado (Magíster o Doctorado)';

export type AIExperience = 
  | 'Nula'
  | 'Básica (cursos introductorios)'
  | 'Intermedia-Avanzada (proyectos o investigación)';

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

export interface BlockMetrics {
  exactitud_global: number;
  exactitud_atajos: number;
  sensibilidad: number;
  especificidad: number;
  exactitud_solo_clase: number;
  mediana_latencia_ms: number;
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
  raw_tlx_score?: number;
  tlx_responses?: RawTlxSurveyData;
}

export interface ExperimentSession {
  experimentId: string;
  academicLevel: AcademicLevel;
  aiExperience: AIExperience;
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
