import React, { useEffect } from 'react';
import { HeartHandshake, CheckCircle2, ShieldCheck } from 'lucide-react';
import confetti from 'canvas-confetti';

interface Props {
  experimentId: string;
  onRestart?: () => void;
}

export const FinishedScreen: React.FC<Props> = ({ experimentId }) => {
  useEffect(() => {
    // Lanzar efecto de confeti
    try {
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 }
      });
    } catch {
      // Ignorar si falla
    }
  }, []);

  return (
    <div className="max-w-2xl mx-auto px-4 py-12">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden text-center transition-colors">
        {/* Banner */}
        <div className="bg-gradient-to-r from-emerald-800 via-teal-900 to-emerald-900 text-white p-8">
          <div className="w-16 h-16 bg-white/20 rounded-full flex items-center justify-center mx-auto mb-4 border border-white/30">
            <HeartHandshake className="w-8 h-8 text-white" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold">
            ¡Muchas gracias por tu participación!
          </h2>
          <p className="text-emerald-100 text-sm mt-2 max-w-md mx-auto">
            Tus respuestas y tiempos han sido registrados exitosamente en la base de datos de investigación.
          </p>
        </div>

        {/* Cuerpo */}
        <div className="p-8 space-y-6">
          <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-5 text-left space-y-3">
            <div className="flex items-center gap-2 text-slate-800 dark:text-slate-100 font-semibold text-sm">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              <span>Estudio finalizado correctamente</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Tu aporte permitirá a la Escuela de Ingeniería Informática de la Universidad de Valparaíso avanzar en la comprensión de cómo los humanos interactúan con atajos explicables en modelos de visión artificial.
            </p>
            <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              <span className="flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                ID de sesión anónima:
              </span>
              <span className="bg-white dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-200">
                {experimentId.slice(0, 8)}...
              </span>
            </div>
          </div>

          <p className="text-xs text-slate-400 dark:text-slate-500">
            Ya puedes cerrar esta pestaña de forma segura.
          </p>
        </div>
      </div>
    </div>
  );
};
