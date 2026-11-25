import React, { useState, useRef, useEffect } from 'react';
import { ArrowRight, ArrowLeft, ClipboardList, CheckCircle2, AlertCircle } from 'lucide-react';
import { RawTlxSurveyData, ConditionId } from '../types';
import { loadSurveyProgress, saveSurveyProgress, clearSurveyProgress } from '../utils/sessionPersistence';

interface Props {
  type: 'intermediate' | 'final';
  blockNumber: 1 | 2;
  conditionId?: ConditionId;
  onSubmit: (data: RawTlxSurveyData) => void;
  isLoading?: boolean;
}

interface QuestionDef {
  id: 'demanda_mental' | 'demanda_fisica' | 'demanda_temporal' | 'rendimiento' | 'esfuerzo' | 'nivel_frustracion';
  emoji: string;
  text: string;
  minLabel: string;
  maxLabel: string;
  isPerformance?: boolean;
}

const SECTION_1_QUESTIONS: QuestionDef[] = [
  {
    id: 'demanda_mental',
    emoji: '🧠',
    text: '¿Cuánta actividad mental y perceptiva fue necesaria para realizar la tarea (por ejemplo: pensar, decidir, calcular, recordar, buscar, investigar)? ¿Fue una tarea fácil o difícil, simple o compleja?',
    minLabel: 'Muy Bajo',
    maxLabel: 'Muy Alto'
  },
  {
    id: 'demanda_fisica',
    emoji: '🏋️',
    text: '¿Cuánta actividad física fue necesaria (por ejemplo: empujar, tirar, girar, controlar, activar)? ¿Fue una tarea fácil o difícil, lenta o rápida, relajada o cansada?',
    minLabel: 'Muy Bajo',
    maxLabel: 'Muy Alto'
  },
  {
    id: 'demanda_temporal',
    emoji: '⏱️',
    text: '¿Cuánta presión de tiempo sintió debido al ritmo o velocidad al que se sucedían las tareas o los elementos de la tarea? ¿Fue el ritmo lento y pausado o rápido y frenético?',
    minLabel: 'Muy Bajo',
    maxLabel: 'Muy Alto'
  }
];

const SECTION_2_QUESTIONS: QuestionDef[] = [
  {
    id: 'rendimiento',
    emoji: '🎯',
    text: '¿Hasta qué punto cree que tuvo éxito en lograr los objetivos de la tarea establecidos por el experimentador (o por usted mismo)? ¿Qué tan satisfecho está con su desempeño?',
    minLabel: 'Muy Malo',
    maxLabel: 'Muy Bueno',
    isPerformance: true
  },
  {
    id: 'esfuerzo',
    emoji: '⚡',
    text: '¿Cuánto tuvo que trabajar (mental y físicamente) para alcanzar su nivel de rendimiento?',
    minLabel: 'Muy Bajo',
    maxLabel: 'Muy Alto'
  },
  {
    id: 'nivel_frustracion',
    emoji: '😣',
    text: '¿Qué tan inseguro, desalentado, irritado, estresado y molesto (frente a seguro, gratificado, contento, relajado y complacido) se sintió durante la tarea?',
    minLabel: 'Muy Bajo',
    maxLabel: 'Muy Alto'
  }
];

export const SurveyScreen: React.FC<Props> = ({ 
  type, 
  blockNumber, 
  conditionId, 
  onSubmit, 
  isLoading = false 
}) => {
  const isIntermediate = type === 'intermediate';
  const containerRef = useRef<HTMLDivElement>(null);

  // Cargar progreso previo guardado si existe
  const [savedSurvey] = useState(() => loadSurveyProgress(type));
  const [section, setSection] = useState<1 | 2>(() => savedSurvey?.section || 1);
  const [answers, setAnswers] = useState<Partial<Record<QuestionDef['id'], number>>>(() => savedSurvey?.answers || {});
  const [comments, setComments] = useState<string>(() => savedSurvey?.comments || '');

  // Guardar respuestas parciales automáticamente
  useEffect(() => {
    saveSurveyProgress(type, section, answers as Record<string, number>, comments);
  }, [type, section, answers, comments]);

  const isSection1Complete = SECTION_1_QUESTIONS.every(q => answers[q.id] !== undefined);
  const isSection2Complete = SECTION_2_QUESTIONS.every(q => answers[q.id] !== undefined);

  const handleSliderChange = (qId: QuestionDef['id'], val: number) => {
    setAnswers(prev => ({
      ...prev,
      [qId]: val
    }));
  };

  const handleNextSection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSection1Complete) return;
    setSection(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (containerRef.current) {
      containerRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handlePrevSection = () => {
    setSection(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (containerRef.current) {
      containerRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSection1Complete || !isSection2Complete) return;

    // Limpiar progreso guardado de la encuesta al enviar
    clearSurveyProgress(type);

    const m = answers.demanda_mental!;
    const f = answers.demanda_fisica!;
    const t = answers.demanda_temporal!;
    const r = answers.rendimiento!;
    const rInv = 100 - r; // Invertir Rendimiento para el cálculo del Raw TLX
    const eScore = answers.esfuerzo!;
    const fr = answers.nivel_frustracion!;

    // Promedio total Raw TLX con rendimiento invertido
    const rawTlxScore = Number(((m + f + t + rInv + eScore + fr) / 6).toFixed(2));

    const payload: RawTlxSurveyData = {
      demanda_mental: m,
      demanda_fisica: f,
      demanda_temporal: t,
      rendimiento: r,
      rendimiento_invertido: rInv,
      esfuerzo: eScore,
      nivel_frustracion: fr,
      raw_tlx_score: rawTlxScore,
      comments: comments.trim() ? comments.trim() : undefined,
      survey_type: type,
      block_number: blockNumber,
      condition_id: conditionId,
      submitted_at: new Date().toISOString()
    };

    onSubmit(payload);
  };

  const currentQuestions = section === 1 ? SECTION_1_QUESTIONS : SECTION_2_QUESTIONS;

  return (
    <div ref={containerRef} className="max-w-3xl mx-auto px-4 py-8">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden transition-colors">
        
        {/* Encabezado */}
        <div className="px-6 sm:px-8 py-6 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-blue-100 dark:bg-blue-950 flex items-center justify-center text-blue-800 dark:text-blue-300 flex-shrink-0">
              <ClipboardList className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
                {isIntermediate ? 'Cuestionario Intermedio (Raw TLX)' : 'Cuestionario Final (Raw TLX)'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isIntermediate 
                  ? 'Evaluación de carga de trabajo tras el Bloque 1'
                  : 'Evaluación de carga de trabajo tras el Bloque 2'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-1 bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-200 text-xs font-bold rounded-full border border-blue-200 dark:border-blue-800">
              Sección {section} de 2
            </span>
          </div>
        </div>

        {/* Recordatorio explícito del bloque anterior */}
        <div className="p-4 sm:p-6 bg-amber-50/80 dark:bg-amber-950/40 border-b border-amber-200/80 dark:border-amber-900/50 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-700 dark:text-amber-400 flex-shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-amber-900 dark:text-amber-200 leading-relaxed">
            <strong className="font-bold">Aviso importante:</strong> Tus respuestas en este cuestionario deben ser evaluadas <span className="underline font-semibold">exclusivamente respecto al bloque anterior (Bloque {blockNumber})</span> que acabas de realizar.
          </div>
        </div>

        {/* Progreso de la sección */}
        <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5">
          <div 
            className="bg-blue-600 dark:bg-blue-500 h-1.5 transition-all duration-300"
            style={{ width: section === 1 ? '50%' : '100%' }}
          />
        </div>

        {/* Formulario */}
        <form onSubmit={section === 1 ? handleNextSection : handleSubmit} className="p-6 sm:p-8 space-y-8">
          
          <div className="space-y-8">
            {currentQuestions.map((q) => {
              const currentVal = answers[q.id];
              const isAnswered = currentVal !== undefined;
              const displayVal = isAnswered ? currentVal : 50;

              return (
                <div 
                  key={q.id}
                  className={`p-5 rounded-2xl border transition-all ${
                    isAnswered 
                      ? 'bg-slate-50/70 dark:bg-slate-800/60 border-slate-300 dark:border-slate-700' 
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  {/* Pregunta con Emoji significativo (sin título textual) */}
                  <div className="flex items-start gap-3 mb-4">
                    <span className="text-2xl sm:text-3xl select-none leading-none pt-0.5" role="img" aria-label="icono">
                      {q.emoji}
                    </span>
                    <p className="text-sm sm:text-base font-medium text-slate-800 dark:text-slate-100 leading-relaxed">
                      {q.text}
                    </p>
                  </div>

                  {/* Indicador de estado / valor */}
                  <div className="flex items-center justify-between text-xs mb-2 px-1">
                    <span className="text-slate-500 dark:text-slate-400 font-medium">
                      Escala (0 a 100)
                    </span>
                    {isAnswered ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-800">
                        <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        Puntaje: {currentVal}
                      </span>
                    ) : (
                      <span className="text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-2.5 py-0.5 rounded-full font-medium text-[11px]">
                        Mueve el control para responder
                      </span>
                    )}
                  </div>

                  {/* Slider de 0 a 100 con pasos de 5 */}
                  <div className="space-y-2">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={displayVal}
                      onChange={(e) => handleSliderChange(q.id, Number(e.target.value))}
                      className="w-full h-2.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-400"
                    />

                    {/* Etiquetas en los extremos y marcas */}
                    <div className="flex justify-between items-center text-xs font-semibold text-slate-600 dark:text-slate-400 pt-1">
                      <span className="text-left">
                        0 <span className="font-normal text-slate-500 dark:text-slate-400">({q.minLabel})</span>
                      </span>
                      <span className="text-slate-400 dark:text-slate-500 font-normal">50</span>
                      <span className="text-right">
                        100 <span className="font-normal text-slate-500 dark:text-slate-400">({q.maxLabel})</span>
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Sección 2: Campo opcional de comentarios */}
          {section === 2 && (
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider block">
                Comentarios u observaciones adicionales sobre el bloque anterior (opcional):
              </label>
              <textarea
                value={comments}
                onChange={(e) => setComments(e.target.value)}
                placeholder="Escribe aquí cualquier observación relevante sobre tu experiencia en este bloque..."
                rows={3}
                className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none bg-slate-50/50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              />
            </div>
          )}

          {/* Botones de navegación y acción */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            {section === 2 ? (
              <button
                type="button"
                onClick={handlePrevSection}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold transition-all cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Volver a preguntas 1–3</span>
              </button>
            ) : (
              <div /> /* Espaciador */
            )}

            {section === 1 ? (
              <button
                type="submit"
                disabled={!isSection1Complete}
                className={`inline-flex items-center gap-2.5 px-7 py-3.5 rounded-xl font-bold text-sm shadow-md transition-all ${
                  isSection1Complete
                    ? 'bg-blue-900 hover:bg-blue-800 dark:bg-blue-800 dark:hover:bg-blue-700 text-white cursor-pointer active:scale-[0.99]'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed shadow-none'
                }`}
              >
                <span>Continuar a la siguiente sección</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!isSection2Complete || isLoading}
                className={`inline-flex items-center gap-2.5 px-8 py-3.5 rounded-xl font-bold text-sm shadow-md transition-all ${
                  isSection2Complete && !isLoading
                    ? 'bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 text-white cursor-pointer active:scale-[0.99]'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed shadow-none'
                }`}
              >
                <span>
                  {isLoading 
                    ? 'Guardando...' 
                    : isIntermediate 
                      ? 'Comenzar segundo bloque' 
                      : 'Finalizar estudio'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Indicación si faltan preguntas por responder */}
          {((section === 1 && !isSection1Complete) || (section === 2 && !isSection2Complete)) && (
            <p className="text-center text-xs text-slate-400 dark:text-slate-500">
              * Por favor responde las 3 preguntas de esta sección para habilitar el botón de continuar.
            </p>
          )}

        </form>
      </div>
    </div>
  );
};
