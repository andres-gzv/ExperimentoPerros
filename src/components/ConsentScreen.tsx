import React, { useState } from 'react';
import { ArrowRight, ShieldCheck, CheckSquare, Square } from 'lucide-react';

interface Props {
  onContinue: () => void;
}

export const ConsentScreen: React.FC<Props> = ({ onContinue }) => {
  const [accepted, setAccepted] = useState(false);

  return (
    <div className="max-w-3xl mx-auto px-4 py-10">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden transition-colors">
        {/* Encabezado */}
        <div className="px-8 py-6 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-blue-100 dark:bg-blue-950 flex items-center justify-center text-blue-800 dark:text-blue-300">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Consentimiento Informado</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Lectura y aceptación obligatoria para participar</p>
          </div>
        </div>

        {/* Cuerpo del consentimiento */}
        <div className="p-8 space-y-6 text-slate-700 dark:text-slate-300 text-sm leading-relaxed">
          <p className="font-medium text-slate-900 dark:text-white">
            Te invitamos a participar en un estudio académico de la Escuela de Ingeniería Informática (Universidad de Valparaíso) sobre cómo las personas evalúan las decisiones de un modelo de clasificación de imágenes.
          </p>

          <div className="bg-slate-50 dark:bg-slate-800/60 p-5 rounded-xl border border-slate-200/80 dark:border-slate-700 space-y-3">
            <p className="font-semibold text-slate-800 dark:text-slate-100">
              ¿En qué consiste?
            </p>
            <p>
              Evaluarás 60 imágenes (divididas en dos bloques) para decidir si aceptas o rechazas la predicción entregada por el sistema. La actividad toma entre 12 y 18 minutos.
            </p>

            <ul className="list-disc pl-5 space-y-2 pt-2 text-slate-700 dark:text-slate-300">
              <li>
                <strong className="text-slate-800 dark:text-slate-100">Requisitos:</strong> Ser mayor de 18 años y contar con visión normal o corregida.
              </li>
              <li>
                <strong className="text-slate-800 dark:text-slate-100">Privacidad y datos:</strong> Tu participación es completamente voluntaria y puedes abandonar en cualquier momento sin consecuencias. Los datos recopilados son estrictamente anónimos y consisten únicamente en tus respuestas, tiempos de reacción, las encuestas de carga mental y una breve caracterización inicial. No se almacena información que permita identificarte.
              </li>
              <li>
                <strong className="text-slate-800 dark:text-slate-100">Responsable y uso de los datos:</strong> Estudio académico conducido por Andrés González, Escuela de Ingeniería Informática, Universidad de Valparaíso. Contacto:{' '}
                <a
                  href="mailto:andres.gonzalezvi@postgrado.uv.cl"
                  className="text-blue-700 dark:text-blue-400 underline hover:text-blue-800 dark:hover:text-blue-300"
                >
                  andrés.gonzalezvi@postgrado.uv.cl
                </a>
                . Los datos anónimos se emplean exclusivamente con fines de investigación y docencia; si abandonas antes de finalizar, tu sesión no se utiliza para análisis final.
              </li>
            </ul>
          </div>

          {/* Casilla de verificación requerida */}
          <div 
            onClick={() => setAccepted(!accepted)}
            className={`p-4 rounded-xl border-2 transition-all cursor-pointer flex items-start gap-3 select-none ${
              accepted 
                ? 'bg-blue-50/70 dark:bg-blue-950/60 border-blue-600 dark:border-blue-500 text-blue-950 dark:text-blue-100' 
                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 text-slate-700 dark:text-slate-300'
            }`}
          >
            <div className="pt-0.5 flex-shrink-0">
              {accepted ? (
                <CheckSquare className="w-5 h-5 text-blue-700" />
              ) : (
                <Square className="w-5 h-5 text-slate-400" />
              )}
            </div>
            <label className="cursor-pointer text-sm font-medium leading-snug">
              Declaro ser mayor de 18 años, tener visión normal o corregida, y acepto participar voluntariamente bajo estas condiciones.
            </label>
          </div>

          {/* Botón Continuar */}
          <div className="pt-4 flex justify-end">
            <button
              onClick={onContinue}
              disabled={!accepted}
              className={`inline-flex items-center gap-2.5 px-7 py-3 rounded-xl font-medium text-sm transition-all focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 ${
                accepted
                  ? 'bg-blue-900 hover:bg-blue-800 text-white shadow-md active:scale-[0.99] cursor-pointer'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed'
              }`}
            >
              <span>Continuar</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
