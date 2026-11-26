import React, { useEffect } from 'react';
import { 
  HeartHandshake, 
  Flame, 
  Eye, 
  Clock, 
  ShieldCheck, 
  Award,
  BarChart3
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { BlockResultData } from '../types';

interface Props {
  experimentId: string;
  block1Result?: BlockResultData | null;
  block2Result?: BlockResultData | null;
  onRestart?: () => void;
}

function formatDuration(ms: number): string {
  if (!ms || ms <= 0) return '0s';
  const totalSec = Math.round(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (min === 0) return `${sec}s`;
  return `${min}m ${sec < 10 ? '0' : ''}${sec}s`;
}

export const FinishedScreen: React.FC<Props> = ({ 
  experimentId, 
  block1Result, 
  block2Result 
}) => {
  // Identificar qué bloque se ejecutó con mapa y cuál sin mapa
  const blockWithMap = [block1Result, block2Result].find(b => b?.has_map);
  const blockWithoutMap = [block1Result, block2Result].find(b => !b?.has_map);

  const accWithMap = blockWithMap?.metrics.exactitud_global ?? 0;
  const accWithoutMap = blockWithoutMap?.metrics.exactitud_global ?? 0;

  const timeWithMap = blockWithMap?.total_time_ms ?? 0;
  const timeWithoutMap = blockWithoutMap?.total_time_ms ?? 0;

  // Precisión combinada de ambos bloques
  const hasBoth = Boolean(blockWithMap && blockWithoutMap);
  const combinedAccuracy = hasBoth
    ? Math.round((accWithMap + accWithoutMap) / 2)
    : Math.round(accWithMap || accWithoutMap);

  const totalTimeMs = timeWithMap + timeWithoutMap;

  // Efecto de confeti durante ~2 segundos escalado según los umbrales de precisión:
  // - < 75%: cantidad moderada
  // - >= 75%: mucho confeti
  // - >= 85%: mucho más confeti
  // - 95%-100%: explosión total que llena toda la pantalla
  useEffect(() => {
    try {
      const duration = 2200;
      const animationEnd = Date.now() + duration;

      let tier: 'normal' | 'high' | 'very-high' | 'maximum';
      if (combinedAccuracy >= 95) {
        tier = 'maximum';
      } else if (combinedAccuracy >= 85) {
        tier = 'very-high';
      } else if (combinedAccuracy >= 75) {
        tier = 'high';
      } else {
        tier = 'normal';
      }

      const intervalTime = tier === 'maximum' ? 170 : 210;

      const intervalId = window.setInterval(() => {
        const timeLeft = animationEnd - Date.now();
        if (timeLeft <= 0) {
          window.clearInterval(intervalId);
          return;
        }

        if (tier === 'maximum') {
          // 95% - 100%: LLENAR LA PANTALLA COMPLETA
          // Cañón izquierdo de alta apertura
          confetti({
            particleCount: 130,
            angle: 60,
            spread: 95,
            origin: { x: 0, y: 0.65 },
            colors: ['#10b981', '#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6', '#ffd700']
          });
          // Cañón derecho de alta apertura
          confetti({
            particleCount: 130,
            angle: 120,
            spread: 95,
            origin: { x: 1, y: 0.65 },
            colors: ['#10b981', '#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6', '#ffd700']
          });
          // Explosión central envolvente
          confetti({
            particleCount: 110,
            spread: 130,
            startVelocity: 45,
            origin: { x: 0.5, y: 0.4 },
            colors: ['#10b981', '#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6', '#ffd700']
          });
        } else if (tier === 'very-high') {
          // 85% - 94%: MUCHO MÁS CONFETI
          confetti({
            particleCount: 85,
            angle: 60,
            spread: 75,
            origin: { x: 0.05, y: 0.7 },
            colors: ['#10b981', '#3b82f6', '#f59e0b', '#ec4899', '#6366f1']
          });
          confetti({
            particleCount: 85,
            angle: 120,
            spread: 75,
            origin: { x: 0.95, y: 0.7 },
            colors: ['#10b981', '#3b82f6', '#f59e0b', '#ec4899', '#6366f1']
          });
          confetti({
            particleCount: 45,
            spread: 80,
            origin: { x: 0.5, y: 0.5 },
            colors: ['#10b981', '#3b82f6', '#f59e0b', '#ec4899', '#6366f1']
          });
        } else if (tier === 'high') {
          // 75% - 84%: MUCHO CONFETI
          confetti({
            particleCount: 60,
            angle: 60,
            spread: 65,
            origin: { x: 0.1, y: 0.7 },
            colors: ['#10b981', '#3b82f6', '#f59e0b', '#ec4899', '#6366f1']
          });
          confetti({
            particleCount: 60,
            angle: 120,
            spread: 65,
            origin: { x: 0.9, y: 0.7 },
            colors: ['#10b981', '#3b82f6', '#f59e0b', '#ec4899', '#6366f1']
          });
        } else {
          // < 75%: Moderado
          confetti({
            particleCount: 20,
            angle: 60,
            spread: 50,
            origin: { x: 0.15, y: 0.75 },
            colors: ['#10b981', '#3b82f6', '#f59e0b']
          });
          confetti({
            particleCount: 20,
            angle: 120,
            spread: 50,
            origin: { x: 0.85, y: 0.75 },
            colors: ['#10b981', '#3b82f6', '#f59e0b']
          });
        }
      }, intervalTime);

      return () => {
        window.clearInterval(intervalId);
      };
    } catch {
      // Ignorar si el entorno no soporta canvas-confetti
    }
  }, [combinedAccuracy]);

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 sm:py-12">
      <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden text-center transition-colors">
        
        {/* Banner de agradecimiento */}
        <div className="bg-gradient-to-r from-emerald-800 via-teal-900 to-emerald-900 text-white p-6 sm:p-8">
          <div className="w-16 h-16 bg-white/20 rounded-2xl flex items-center justify-center mx-auto mb-3 border border-white/30 shadow-inner">
            <HeartHandshake className="w-9 h-9 text-white" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            ¡Muchas gracias por tu participación!
          </h2>
          <p className="text-emerald-100 text-xs sm:text-sm mt-2 max-w-lg mx-auto">
            Tus respuestas y métricas han sido procesadas y registradas con éxito para el estudio.
          </p>
        </div>

        {/* Sección de resultados y métricas */}
        <div className="p-6 sm:p-8 space-y-6">
          
          <div className="text-left space-y-1">
            <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-bold text-base">
              <BarChart3 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <span>Resumen de tu Desempeño en el Experimento</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              A continuación puedes observar tus resultados en cada uno de los bloques evaluados:
            </p>
          </div>

          {/* Grid de 2 bloques: Con Mapa vs Sin Mapa */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            
            {/* Bloque CON Mapa de Atención */}
            <div className="bg-red-50/50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/40 rounded-2xl p-5 text-left flex flex-col justify-between transition-colors">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-1.5 text-red-700 dark:text-red-400 font-bold text-xs uppercase tracking-wider">
                    <Flame className="w-4 h-4 text-red-500" />
                    <span>Bloque con Mapa</span>
                  </div>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-900/60 text-red-800 dark:text-red-200">
                    Con Explicabilidad
                  </span>
                </div>

                <div className="space-y-3">
                  <div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                      Precisión Global:
                    </span>
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
                        {accWithMap}%
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        aciertos
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-red-100 dark:border-red-900/30">
                    <Clock className="w-4 h-4 text-slate-400" />
                    <span>Tiempo empleado:</span>
                    <strong className="font-bold text-slate-800 dark:text-slate-100 font-mono">
                      {formatDuration(timeWithMap)}
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Bloque SIN Mapa de Atención */}
            <div className="bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900/40 rounded-2xl p-5 text-left flex flex-col justify-between transition-colors">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-1.5 text-blue-700 dark:text-blue-400 font-bold text-xs uppercase tracking-wider">
                    <Eye className="w-4 h-4 text-blue-500" />
                    <span>Bloque sin Mapa</span>
                  </div>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-200">
                    Solo Imagen
                  </span>
                </div>

                <div className="space-y-3">
                  <div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                      Precisión Global:
                    </span>
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
                        {accWithoutMap}%
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        aciertos
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-blue-100 dark:border-blue-900/30">
                    <Clock className="w-4 h-4 text-slate-400" />
                    <span>Tiempo empleado:</span>
                    <strong className="font-bold text-slate-800 dark:text-slate-100 font-mono">
                      {formatDuration(timeWithoutMap)}
                    </strong>
                  </div>
                </div>
              </div>
            </div>

          </div>

          {/* Tarjeta de Consolidado General */}
          <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 sm:p-5 text-left flex flex-col sm:flex-row items-center justify-between gap-4 transition-colors">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
                <Award className="w-6 h-6" />
              </div>
              <div>
                <span className="text-[11px] uppercase tracking-wider font-bold text-slate-400">
                  Rendimiento General
                </span>
                <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                  Promedio de Precisión Total
                </h4>
              </div>
            </div>

            <div className="flex items-center gap-6">
              <div className="text-right">
                <span className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400">
                  {combinedAccuracy}%
                </span>
                <span className="block text-[11px] text-slate-400">
                  precisión combinada
                </span>
              </div>
              <div className="h-8 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block" />
              <div className="text-right">
                <span className="text-lg sm:text-xl font-bold font-mono text-slate-800 dark:text-slate-200">
                  {formatDuration(totalTimeMs)}
                </span>
                <span className="block text-[11px] text-slate-400">
                  tiempo total
                </span>
              </div>
            </div>
          </div>

          {/* Información científica y ID de sesión */}
          <div className="pt-2 text-xs text-slate-500 dark:text-slate-400 space-y-3">
            <p className="leading-relaxed">
              Tu aporte permitirá a la Escuela de Ingeniería Informática de la Universidad de Valparaíso analizar el impacto de las explicaciones visuales en la toma de decisiones humanas frente a atajos algorítmicos.
            </p>
            
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-blue-500" />
                ID de sesión anónima:
              </span>
              <span className="bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-200">
                {experimentId}
              </span>
            </div>

            <p className="text-[11px] text-slate-400 dark:text-slate-500 pt-2">
              Ya puedes cerrar esta pestaña de forma segura.
            </p>
          </div>

        </div>
      </div>
    </div>
  );
};
