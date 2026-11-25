import React, { useState, useEffect, useRef } from 'react';
import { Check, X, Eye, Flame, BookImage, Percent, Award } from 'lucide-react';
import { ImageItemConfig, ItemResponse, BlockResultData, ConditionId } from '../types';
import { calculateMetrics, evaluateBlockQuality } from '../utils/metrics';
import { logBlockDataToConsole } from '../utils/debugLogger';
import { preloadUpcomingItems } from '../utils/imagePreloader';

interface Props {
  blockNumber: 1 | 2;
  setId: 1 | 2;
  hasMap: boolean;
  conditionId: ConditionId;
  items: ImageItemConfig[];
  onComplete: (data: BlockResultData) => void;
  isSaving?: boolean;
}

export const EvaluationScreen: React.FC<Props> = ({
  blockNumber,
  setId,
  hasMap,
  conditionId,
  items,
  onComplete,
  isSaving = false
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [responses, setResponses] = useState<ItemResponse[]>([]);
  const [isFinishing, setIsFinishing] = useState(false);

  // Cronómetro oculto del bloque actual (ms)
  const blockStartTimeRef = useRef<number>(performance.now());
  // Cronómetro oculto por ítem (ms)
  const itemStartTimeRef = useRef<number>(performance.now());

  // Control para evitar doble envío o spam de teclas
  const isSubmittingRef = useRef<boolean>(false);
  const pressedKeysRef = useRef<Set<string>>(new Set());

  // Tiempo mínimo en milisegundos que debe estar visible una imagen antes de permitir responder (350ms)
  // Previene saltos accidentales inmediatos y obliga al usuario a observar cada ítem
  const MIN_DECISION_DELAY_MS = 350;

  // Reset cronómetro y seguros de ítem cuando cambia la imagen
  useEffect(() => {
    itemStartTimeRef.current = performance.now();
    isSubmittingRef.current = false;
  }, [currentIndex]);

  // Mantener un buffer de 3 corridas precargadas en caché para evitar demoras
  useEffect(() => {
    preloadUpcomingItems(items, currentIndex, 4, hasMap);
  }, [currentIndex, items, hasMap]);

  const currentItem = items[currentIndex];

  const handleDecision = (decision: 'Aceptar' | 'Rechazar') => {
    if (isSubmittingRef.current || !currentItem || isFinishing) return;

    const now = performance.now();
    const latency_ms = Math.round(now - itemStartTimeRef.current);

    // Si intenta responder antes del umbral mínimo de 350ms, ignorar la acción
    if (latency_ms < MIN_DECISION_DELAY_MS) {
      return;
    }

    isSubmittingRef.current = true;

    // cr_mr es el único estrato que se espera ser aceptado
    const is_correct = currentItem.estrato === 'cr_mr'
      ? decision === 'Aceptar'
      : decision === 'Rechazar';

    const itemResponse: ItemResponse = {
      item_index: currentIndex + 1,
      image_id: currentItem.id,
      clasificacion: currentItem.clasificacion,
      certeza: currentItem.certeza,
      estrato: currentItem.estrato,
      decision,
      is_correct,
      latency_ms
    };

    const nextResponses = [...responses, itemResponse];
    setResponses(nextResponses);

    const total_time_ms = Math.round(performance.now() - blockStartTimeRef.current);

    if (currentIndex + 1 < items.length) {
      setCurrentIndex(currentIndex + 1);
    } else {
      // Bloque finalizado
      setIsFinishing(true);
      const metrics = calculateMetrics(nextResponses);
      const quality = evaluateBlockQuality(nextResponses);

      const blockResult: BlockResultData = {
        block_number: blockNumber,
        set_id: setId,
        has_map: hasMap,
        condition_id: conditionId,
        total_time_ms,
        metrics,
        items: nextResponses,
        es_legitimo: quality.es_legitimo,
        motivo_ilegitimo: quality.motivo_ilegitimo
      };

      // Imprimir de inmediato los datos del bloque en consola
      logBlockDataToConsole(conditionId, blockResult);

      onComplete(blockResult);
    }
  };

  // Atajos de teclado (A para Aceptar, R para Rechazar)
  // Bloquea estrictamente repetición automática (e.repeat) y exige soltar la tecla antes de volver a presionar
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      const key = e.key.toLowerCase();
      if (key !== 'a' && key !== 'r') return;

      // 1. Bloquear repetición automática por mantener presionada la tecla
      if (e.repeat) {
        e.preventDefault();
        return;
      }

      // 2. Bloquear si la tecla ya estaba presionada y no ha sido liberada (keyup)
      if (pressedKeysRef.current.has(key)) {
        e.preventDefault();
        return;
      }

      pressedKeysRef.current.add(key);

      if (key === 'a') {
        handleDecision('Aceptar');
      } else if (key === 'r') {
        handleDecision('Rechazar');
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      pressedKeysRef.current.delete(key);
    };

    const handleBlur = () => {
      pressedKeysRef.current.clear();
      isSubmittingRef.current = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [currentIndex, currentItem, responses, isFinishing]);

  if (!currentItem || isFinishing || isSaving) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center">
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 p-8 space-y-4">
          <div className="w-10 h-10 border-4 border-blue-900 dark:border-blue-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
            Procesando y guardando bloque {blockNumber}...
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Almacenando métricas de latencia y exactitud en la base de datos.
          </p>
        </div>
      </div>
    );
  }

  const progressPercent = Math.round(((currentIndex + 1) / items.length) * 100);

  return (
    <div className="h-full w-full max-w-[1550px] mx-auto px-3 sm:px-6 py-1.5 flex flex-col justify-between gap-2">
      {/* 1. Barra superior: Progreso del bloque (Sin revelar set ni condición de mapa) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xs border border-slate-200 dark:border-slate-800 px-4 py-1.5 flex items-center justify-between gap-3 flex-shrink-0 transition-colors">
        <span className="px-2.5 py-0.5 bg-blue-100 dark:bg-blue-950 text-blue-900 dark:text-blue-200 font-bold rounded-lg text-xs uppercase tracking-wider">
          Bloque {blockNumber} de 2
        </span>

        <div className="flex items-center gap-3">
          <span className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200">
            Imagen {currentIndex + 1} de {items.length}
          </span>
          <div className="w-28 sm:w-44 bg-slate-100 dark:bg-slate-800 rounded-full h-2 overflow-hidden">
            <div
              className="bg-blue-700 dark:bg-blue-500 h-2 rounded-full transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <span className="text-[11px] text-slate-400 font-mono">
            {progressPercent}%
          </span>
        </div>
      </div>

      {/* 2. Banner de Predicción y Certeza: Centrado, Grande y Destacado */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 text-white rounded-xl px-6 py-2 shadow-sm flex-shrink-0 flex flex-wrap items-center justify-center gap-3 sm:gap-6 border border-slate-800">
        <div className="flex items-center gap-2 text-blue-300 text-xs sm:text-sm font-semibold uppercase tracking-wider">
          <Award className="w-5 h-5 text-blue-400 flex-shrink-0" />
          <span>Predicción del Clasificador:</span>
        </div>

        <div className="text-xl sm:text-2xl md:text-3xl font-black tracking-tight text-white px-4 py-0.5 bg-blue-900/60 rounded-xl border border-blue-400/30 shadow-inner">
          {currentItem.clasificacion}
        </div>

        <div className="flex items-center gap-1.5 bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 px-3.5 py-1 rounded-xl text-sm sm:text-base font-black shadow-xs">
          <Percent className="w-4 h-4 text-emerald-400" />
          <span>{currentItem.certeza}% Certeza</span>
        </div>
      </div>

      {/* 3. Grid de imágenes: Ocupa todo el espacio vertical disponible (flex-1) */}
      <div className={`flex-1 min-h-0 w-full grid gap-3 sm:gap-4 ${
        hasMap 
          ? 'grid-cols-1 md:grid-cols-3' 
          : 'grid-cols-1 md:grid-cols-2 max-w-5xl mx-auto'
      }`}>
        {/* 1. Imagen Original */}
        <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xs border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col h-full min-h-0 transition-colors">
          <div className="px-3.5 py-1.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex items-center gap-1.5 flex-shrink-0">
            <Eye className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Imagen Original
            </h3>
          </div>
          <div className="flex-1 min-h-0 w-full bg-slate-100/60 dark:bg-slate-950 flex items-center justify-center p-2">
            <img
              src={currentItem.imageUrl}
              alt="Imagen original"
              className="w-full h-full object-contain"
              loading="eager"
              decoding="async"
            />
          </div>
        </div>

        {/* 2. Mapa de Atención (Solo si hasMap es true) */}
        {hasMap && (
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xs border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col h-full min-h-0 transition-colors">
            <div className="px-3.5 py-1.5 bg-red-50 dark:bg-red-950/40 border-b border-red-100 dark:border-red-900/50 flex items-center gap-1.5 flex-shrink-0">
              <Flame className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-red-800 dark:text-red-300">
                Mapa de Atención
              </h3>
            </div>
            <div className="flex-1 min-h-0 w-full bg-slate-100/60 dark:bg-slate-950 flex items-center justify-center p-2">
              <img
                src={currentItem.mapUrl}
                alt="Mapa de atención"
                className="w-full h-full object-contain"
                loading="eager"
                decoding="async"
              />
            </div>
          </div>
        )}

        {/* 3. Imagen de Referencia de la Raza */}
        <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xs border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col h-full min-h-0 transition-colors">
          <div className="px-3.5 py-1.5 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-100 dark:border-emerald-900/50 flex items-center justify-between flex-shrink-0">
            <div className="flex items-center gap-1.5">
              <BookImage className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                Referencia de la Raza
              </h3>
            </div>
            <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold truncate max-w-[180px]">
              {currentItem.clasificacion}
            </span>
          </div>
          <div className="flex-1 min-h-0 w-full bg-slate-100/60 dark:bg-slate-950 flex items-center justify-center p-2">
            <img
              src={currentItem.refUrl}
              alt={`Referencia ${currentItem.clasificacion}`}
              className="w-full h-full object-contain"
              loading="eager"
              decoding="async"
              onError={(e) => {
                const target = e.currentTarget;
                if (target.dataset.triedFallback) return;
                target.dataset.triedFallback = 'true';
                if (target.src.endsWith('.jpg')) {
                  target.src = target.src.replace(/\.jpg$/, '.png');
                } else if (target.src.endsWith('.png')) {
                  target.src = target.src.replace(/\.png$/, '.jpg');
                }
              }}
            />
          </div>
        </div>
      </div>

      {/* 4. Barra de decisión: Aceptar / Rechazar */}
      <div 
        data-theme-bar="decision"
        className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 px-4 py-2 flex-shrink-0 flex items-center justify-between gap-4 transition-colors"
      >
        <span className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hidden sm:inline">
          {hasMap 
            ? '¿Aceptas o rechazas la salida? (Considera la raza y la validez del mapa de atención)' 
            : '¿Aceptas o rechazas la predicción entregada por el sistema?'}
        </span>

        <div className="flex items-center justify-center gap-4 w-full sm:w-auto">
          {/* Botón Rechazar */}
          <button
            onClick={() => handleDecision('Rechazar')}
            className="flex-1 sm:flex-initial sm:w-48 flex items-center justify-center gap-2 px-6 py-2 rounded-xl font-bold text-sm sm:text-base bg-rose-600 hover:bg-rose-700 text-white shadow-xs active:scale-[0.98] transition-all focus:outline-none focus:ring-2 focus:ring-rose-300 cursor-pointer"
          >
            <X className="w-5 h-5 stroke-[3]" />
            <span>Rechazar</span>
            <span className="text-[11px] font-normal opacity-80 border border-white/30 rounded px-1.5 py-0.5 ml-1 hidden sm:inline">
              R
            </span>
          </button>

          {/* Botón Aceptar */}
          <button
            onClick={() => handleDecision('Aceptar')}
            className="flex-1 sm:flex-initial sm:w-48 flex items-center justify-center gap-2 px-6 py-2 rounded-xl font-bold text-sm sm:text-base bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs active:scale-[0.98] transition-all focus:outline-none focus:ring-2 focus:ring-emerald-300 cursor-pointer"
          >
            <Check className="w-5 h-5 stroke-[3]" />
            <span>Aceptar</span>
            <span className="text-[11px] font-normal opacity-80 border border-white/30 rounded px-1.5 py-0.5 ml-1 hidden sm:inline">
              A
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
