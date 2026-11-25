import { AppStep, ConditionId, ImageItemConfig, ItemResponse } from '../types';

export interface SavedSession {
  step: AppStep;
  experimentId: string;
  block1Condition: ConditionId | null;
  block2Condition: ConditionId | null;
  block1Items: ImageItemConfig[];
  block2Items: ImageItemConfig[];
  timestamp: number;
}

export interface SavedBlockProgress {
  responses: ItemResponse[];
  elapsedMs: number;
}

export interface SavedSurveyProgress {
  section: 1 | 2;
  answers: Record<string, number>;
  comments: string;
}

const SESSION_KEY = 'exp_active_session';
const BLOCK_KEY_PREFIX = 'exp_block_progress_';
const SURVEY_KEY_PREFIX = 'exp_survey_progress_';

// 1. Guardar estado general de la aplicación
export const saveSession = (data: Omit<SavedSession, 'timestamp'>) => {
  try {
    const payload: SavedSession = {
      ...data,
      timestamp: Date.now()
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(payload));
  } catch (err) {
    console.warn('No se pudo guardar la sesión en localStorage:', err);
  }
};

// 2. Cargar estado general guardado
export const loadSession = (): SavedSession | null => {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as SavedSession;
    
    // Si la sesión tiene más de 24 horas, descartarla para evitar estados obsoletos
    const ONE_DAY_MS = 24 * 60 * 60 * 1000;
    if (Date.now() - session.timestamp > ONE_DAY_MS) {
      clearAllSessionData();
      return null;
    }
    return session;
  } catch (err) {
    console.warn('Error leyendo sesión previa:', err);
    return null;
  }
};

// 3. Progreso dentro de un bloque de evaluación (respuestas parciales y tiempo acumulado)
export const saveBlockProgress = (blockNumber: 1 | 2, responses: ItemResponse[], elapsedMs: number) => {
  try {
    const payload: SavedBlockProgress = { responses, elapsedMs };
    localStorage.setItem(`${BLOCK_KEY_PREFIX}${blockNumber}`, JSON.stringify(payload));
  } catch (err) {
    console.warn('Error guardando progreso del bloque:', err);
  }
};

export const loadBlockProgress = (blockNumber: 1 | 2): SavedBlockProgress | null => {
  try {
    const raw = localStorage.getItem(`${BLOCK_KEY_PREFIX}${blockNumber}`);
    if (!raw) return null;
    return JSON.parse(raw) as SavedBlockProgress;
  } catch (err) {
    console.warn('Error leyendo progreso del bloque:', err);
    return null;
  }
};

export const clearBlockProgress = (blockNumber: 1 | 2) => {
  try {
    localStorage.removeItem(`${BLOCK_KEY_PREFIX}${blockNumber}`);
  } catch (err) {
    console.warn('Error borrando progreso del bloque:', err);
  }
};

// 4. Progreso dentro de una encuesta
export const saveSurveyProgress = (
  type: 'intermediate' | 'final', 
  section: 1 | 2, 
  answers: Record<string, number>, 
  comments: string
) => {
  try {
    const payload: SavedSurveyProgress = { section, answers, comments };
    localStorage.setItem(`${SURVEY_KEY_PREFIX}${type}`, JSON.stringify(payload));
  } catch (err) {
    console.warn('Error guardando progreso de la encuesta:', err);
  }
};

export const loadSurveyProgress = (type: 'intermediate' | 'final'): SavedSurveyProgress | null => {
  try {
    const raw = localStorage.getItem(`${SURVEY_KEY_PREFIX}${type}`);
    if (!raw) return null;
    return JSON.parse(raw) as SavedSurveyProgress;
  } catch (err) {
    console.warn('Error leyendo progreso de la encuesta:', err);
    return null;
  }
};

export const clearSurveyProgress = (type: 'intermediate' | 'final') => {
  try {
    localStorage.removeItem(`${SURVEY_KEY_PREFIX}${type}`);
  } catch (err) {
    console.warn('Error borrando progreso de la encuesta:', err);
  }
};

// 5. Limpiar todo al finalizar el experimento
export const clearAllSessionData = () => {
  try {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(`${BLOCK_KEY_PREFIX}1`);
    localStorage.removeItem(`${BLOCK_KEY_PREFIX}2`);
    localStorage.removeItem(`${SURVEY_KEY_PREFIX}intermediate`);
    localStorage.removeItem(`${SURVEY_KEY_PREFIX}final`);
  } catch (err) {
    console.warn('Error limpiando datos de sesión:', err);
  }
};
