import React from 'react';
import {
  ArrowRight,
  Eye,
  Flame,
  BookImage,
  Check,
  X,
  Award,
  Percent,
  Clock
} from 'lucide-react';

interface Props {
  blockNumber: 1 | 2;
  hasMap: boolean;
  onStart: () => void;
}

export const BlockIntroScreen: React.FC<Props> = ({
  blockNumber,
  hasMap,
  onStart
}) => {
  return (
    <div className="max-w-3xl mx-auto px-4 py-4 sm:py-6">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden transition-colors">

        {/* Encabezado compacto (sin revelar condición) */}
        <div className="px-6 py-4 bg-slate-900 dark:bg-slate-950 text-white flex items-center justify-between border-b border-slate-800">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-400">
              Bloque {blockNumber} de 2 • 30 imágenes
            </span>
            <h2 className="text-lg sm:text-xl font-bold text-white">
              Instrucciones de Evaluación
            </h2>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-4">

          {/* Reglas de Decisión según los elementos presentados */}
          {hasMap ? (
            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200">
              <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-sm">
                <Flame className="w-4 h-4 text-red-500" />
                <span>¿Cómo evaluar cada imagen en este bloque?</span>
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-snug">
                El mapa térmico (<span className="text-red-600 dark:text-red-400 font-bold">rojo/amarillo</span>) muestra en qué zonas se enfocó la IA. Tu decisión depende <strong>tanto de la raza predicha como de la justificación del mapa</strong>:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div className="bg-white dark:bg-slate-900 p-3 rounded-lg border border-emerald-300 dark:border-emerald-700/60 space-y-1">
                  <div className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300 font-bold text-xs uppercase">
                    <Check className="w-3.5 h-3.5 stroke-[3] text-emerald-600 dark:text-emerald-400" /> Aceptar (tecla A)
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Solo si la raza coincide con la referencia <strong>Y</strong> el foco principal del mapa está sobre el perro.
                  </p>
                </div>

                <div className="bg-white dark:bg-slate-900 p-3 rounded-lg border border-rose-300 dark:border-rose-700/60 space-y-1">
                  <div className="flex items-center gap-1.5 text-rose-800 dark:text-rose-300 font-bold text-xs uppercase">
                    <X className="w-3.5 h-3.5 stroke-[3] text-rose-600 dark:text-rose-400" /> Rechazar (tecla R)
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Si la raza no coincide, <strong>O si el foco principal del mapa recae en el fondo u otros objetos.</strong>.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-2 text-xs sm:text-sm text-slate-800 dark:text-slate-200">
              <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-sm">
                <Eye className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>¿Cómo evaluar cada imagen en este bloque?</span>
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-snug">
                Evalúa si la <strong>raza predicha</strong> por la IA corresponde al perro de la foto comparándolo con la referencia oficial:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div className="bg-white dark:bg-slate-900 p-3 rounded-lg border border-emerald-300 dark:border-emerald-700/60 space-y-1">
                  <div className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300 font-bold text-xs uppercase">
                    <Check className="w-3.5 h-3.5 stroke-[3] text-emerald-600 dark:text-emerald-400" /> Aceptar (tecla A)
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Si la raza predicha coincide con el perro mostrado.
                  </p>
                </div>
                <div className="bg-white dark:bg-slate-900 p-3 rounded-lg border border-rose-300 dark:border-rose-700/60 space-y-1">
                  <div className="flex items-center gap-1.5 text-rose-800 dark:text-rose-300 font-bold text-xs uppercase">
                    <X className="w-3.5 h-3.5 stroke-[3] text-rose-600 dark:text-rose-400" /> Rechazar (tecla R)
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Si la raza predicha no corresponde al perro mostrado.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Maqueta visual compacta: Ubicación de las cosas en pantalla */}
          <div className="bg-slate-900 dark:bg-slate-950 p-3 rounded-xl border border-slate-800 dark:border-slate-800 text-white space-y-2">
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center justify-between">
              <span>Ubicación de elementos en pantalla:</span>
              <span className="text-[10px] text-slate-500 font-mono">Vista previa</span>
            </div>

            {/* 1. Predicción */}
            <div className="bg-slate-800/90 dark:bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-700 dark:border-slate-800 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <Award className="w-3.5 h-3.5 text-blue-400" />
                <span className="font-bold text-white">1. Raza predicha</span>
              </div>
              <div className="flex items-center gap-1 text-emerald-400 text-[11px] font-bold">
                <Percent className="w-3 h-3" />
                <span>Certeza (%)</span>
              </div>
            </div>

            {/* 2. Grid de imágenes */}
            <div className={`grid gap-2 ${hasMap ? 'grid-cols-3' : 'grid-cols-2'}`}>
              <div className="bg-slate-800/80 dark:bg-slate-900 p-2 rounded-lg border border-slate-700 dark:border-slate-800 text-center">
                <div className="text-[10px] font-bold text-blue-300 uppercase flex items-center justify-center gap-1">
                  <Eye className="w-3 h-3" /> 2. Foto a evaluar
                </div>
                <div className="h-14 mt-1 bg-slate-700/50 dark:bg-slate-800 rounded flex items-center justify-center text-[10px] text-slate-400 border border-slate-600/40">
                  Perro original
                </div>
              </div>

              {hasMap && (
                <div className="bg-slate-800/80 dark:bg-slate-900 p-2 rounded-lg border border-red-500/30 dark:border-red-500/40 text-center">
                  <div className="text-[10px] font-bold text-red-300 uppercase flex items-center justify-center gap-1">
                    <Flame className="w-3 h-3 text-red-400" /> 3. Mapa de calor
                  </div>
                  <div className="h-14 mt-1 bg-gradient-to-br from-red-600/40 to-blue-600/30 rounded flex items-center justify-center text-[10px] text-red-200 border border-red-400/20 font-medium px-1 leading-tight">
                    ¿Miró al perro o al fondo?
                  </div>
                </div>
              )}

              <div className="bg-slate-800/80 dark:bg-slate-900 p-2 rounded-lg border border-emerald-500/30 dark:border-emerald-500/40 text-center">
                <div className="text-[10px] font-bold text-emerald-300 uppercase flex items-center justify-center gap-1">
                  <BookImage className="w-3 h-3 text-emerald-400" /> {hasMap ? '4' : '3'}. Referencia
                </div>
                <div className="h-14 mt-1 bg-emerald-950/30 rounded flex items-center justify-center text-[10px] text-emerald-300 border border-emerald-600/20">
                  Foto referencia de raza predicha
                </div>
              </div>
            </div>

            {/* 3. Botones de decisión */}
            <div className="bg-slate-800/90 dark:bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-700 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="text-[11px] text-slate-400 hidden sm:inline">
                {hasMap ? '5' : '4'}. Decisión:
              </span>
              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <span className="bg-rose-600 text-white text-[11px] px-3 py-1 rounded-md font-bold flex items-center gap-1">
                  <X className="w-3 h-3" /> Rechazar (R)
                </span>
                <span className="bg-emerald-600 text-white text-[11px] px-3 py-1 rounded-md font-bold flex items-center gap-1">
                  <Check className="w-3 h-3" /> Aceptar (A)
                </span>
              </div>
            </div>
          </div>

          {/* Pie de pantalla: Aviso de tiempo y botón */}
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800">
            <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              El tiempo comenzará al presionar el botón.
            </span>

            <button
              onClick={onStart}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl font-bold text-sm bg-blue-900 hover:bg-blue-800 dark:bg-blue-800 dark:hover:bg-blue-700 text-white shadow-md active:scale-[0.99] transition-all cursor-pointer"
            >
              <span>Comenzar Bloque {blockNumber}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

        </div>
      </div>
    </div>
  );
};
