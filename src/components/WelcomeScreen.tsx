import React from 'react';
import { ArrowRight, BookOpen, Clock, Eye } from 'lucide-react';

interface Props {
  onEnter: () => void;
}

export const WelcomeScreen: React.FC<Props> = ({ onEnter }) => {
  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden transition-colors">
        {/* Banner decorativo UV */}
        <div className="bg-gradient-to-r from-blue-950 via-blue-900 to-indigo-900 px-8 py-10 text-white text-center relative overflow-hidden">
          <div className="absolute -right-12 -top-12 w-48 h-48 bg-blue-500/10 rounded-full blur-2xl" />
          <div className="absolute -left-12 -bottom-12 w-48 h-48 bg-indigo-500/10 rounded-full blur-2xl" />
          
          <span className="inline-block px-3 py-1 bg-blue-800/60 border border-blue-400/30 rounded-full text-xs font-medium tracking-wide uppercase mb-3">
            Investigación Académica
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mb-3">
            Estudio sobre validación de salidas de clasificadores de imágenes
          </h1>
          <p className="text-blue-100 text-sm sm:text-base max-w-xl mx-auto font-light">
            Escuela de Ingeniería Informática · Universidad de Valparaíso
          </p>
        </div>

        {/* Contenido principal */}
        <div className="p-8 sm:p-10 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 rounded-xl p-4 text-center">
              <Clock className="w-6 h-6 text-blue-700 dark:text-blue-400 mx-auto mb-2" />
              <div className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider font-medium">Duración</div>
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 mt-1">12 – 18 minutos</div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 rounded-xl p-4 text-center">
              <BookOpen className="w-6 h-6 text-blue-700 dark:text-blue-400 mx-auto mb-2" />
              <div className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider font-medium">Estructura</div>
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 mt-1">2 bloques de 30 imágenes</div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 rounded-xl p-4 text-center">
              <Eye className="w-6 h-6 text-blue-700 dark:text-blue-400 mx-auto mb-2" />
              <div className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider font-medium">Tarea</div>
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 mt-1">Aceptar o Rechazar</div>
            </div>
          </div>

          <div className="prose prose-slate max-w-none text-slate-600 dark:text-slate-300 text-sm leading-relaxed space-y-3">
            <p>
              Bienvenido/a a la plataforma del experimento. A través de esta prueba evaluaremos cómo las personas
              analizan e interpretan las predicciones entregadas por sistemas de inteligencia artificial en tareas de
              clasificación visual.
            </p>
            <p>
              Tu colaboración es fundamental para comprender el impacto de las explicaciones y atajos de aprendizaje en
              la toma de decisiones. Al presionar el botón a continuación accederás al consentimiento informado.
            </p>
          </div>

          <div className="pt-4 flex justify-center">
            <button
              onClick={onEnter}
              className="inline-flex items-center gap-3 px-8 py-3.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white font-medium text-base shadow-md shadow-blue-950/20 transition-all hover:shadow-lg active:scale-[0.99] focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
            >
              <span>Entrar</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
