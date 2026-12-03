import React, { useState } from 'react';
import { ArrowRight, UserCheck, GraduationCap, BrainCircuit, Dog } from 'lucide-react';
import { AcademicLevel, AIExperience, DogBreedKnowledge } from '../types';

interface Props {
  onSubmit: (
    academicLevel: AcademicLevel,
    aiExperience: AIExperience,
    dogBreedKnowledge: DogBreedKnowledge
  ) => void;
  isLoading?: boolean;
}

const ACADEMIC_LEVELS: AcademicLevel[] = [
  'Pregrado (1°–3° año)',
  'Pregrado (4°–5°+ año)',
  'Postgrado (Magíster o Doctorado)'
];

const AI_EXPERIENCE_LEVELS: AIExperience[] = [
  'Nula',
  'Básica (cursos introductorios)',
  'Intermedia-Avanzada (proyectos o investigación)'
];

const DOG_BREED_KNOWLEDGE_LEVELS: DogBreedKnowledge[] = [
  'Apenas reconozco razas comunes',
  'Reconozco varias razas habituales',
  'Conozco y puedo distinguir muchas razas'
];

export const ProfileScreen: React.FC<Props> = ({ onSubmit, isLoading = false }) => {
  const [academicLevel, setAcademicLevel] = useState<AcademicLevel | null>(null);
  const [aiExperience, setAiExperience] = useState<AIExperience | null>(null);
  const [dogBreedKnowledge, setDogBreedKnowledge] = useState<DogBreedKnowledge | null>(null);

  const canProceed = Boolean(academicLevel && aiExperience && dogBreedKnowledge);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (academicLevel && aiExperience && dogBreedKnowledge) {
      onSubmit(academicLevel, aiExperience, dogBreedKnowledge);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-10">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden transition-colors">
        {/* Encabezado */}
        <div className="px-8 py-6 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-blue-100 dark:bg-blue-950 flex items-center justify-center text-blue-800 dark:text-blue-300">
            <UserCheck className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Perfil del Participante</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Breve caracterización inicial anónima</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-8 space-y-8">
          {/* Pregunta 1: Nivel académico actual */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-blue-700 dark:text-blue-400" />
              <label className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Nivel académico actual:
              </label>
            </div>
            <div className="space-y-2.5">
              {ACADEMIC_LEVELS.map((level) => {
                const isSelected = academicLevel === level;
                return (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setAcademicLevel(level)}
                    className={`w-full text-left p-3.5 rounded-xl border-2 transition-all flex items-center justify-between cursor-pointer ${isSelected
                        ? 'border-blue-700 dark:border-blue-500 bg-blue-50/80 dark:bg-blue-950/60 text-blue-950 dark:text-blue-100 font-medium'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                      }`}
                  >
                    <span className="text-sm">{level}</span>
                    <span className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${isSelected ? 'border-blue-700 bg-blue-700 dark:border-blue-500 dark:bg-blue-500' : 'border-slate-300 dark:border-slate-600'
                      }`}>
                      {isSelected && <span className="w-1.5 h-1.5 bg-white rounded-full" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pregunta 2: Experiencia previa con IA/ML */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <BrainCircuit className="w-5 h-5 text-blue-700 dark:text-blue-400" />
              <label className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Experiencia técnica con modelos de Inteligencia Artificial / Machine Learning (no modelos de chat):
              </label>
            </div>
            <div className="space-y-2.5">
              {AI_EXPERIENCE_LEVELS.map((exp) => {
                const isSelected = aiExperience === exp;
                return (
                  <button
                    key={exp}
                    type="button"
                    onClick={() => setAiExperience(exp)}
                    className={`w-full text-left p-3.5 rounded-xl border-2 transition-all flex items-center justify-between cursor-pointer ${isSelected
                        ? 'border-blue-700 dark:border-blue-500 bg-blue-50/80 dark:bg-blue-950/60 text-blue-950 dark:text-blue-100 font-medium'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                      }`}
                  >
                    <span className="text-sm">{exp}</span>
                    <span className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${isSelected ? 'border-blue-700 bg-blue-700 dark:border-blue-500 dark:bg-blue-500' : 'border-slate-300 dark:border-slate-600'
                      }`}>
                      {isSelected && <span className="w-1.5 h-1.5 bg-white rounded-full" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pregunta 3: Conocimiento en razas de perros */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Dog className="w-5 h-5 text-blue-700 dark:text-blue-400" />
              <label className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Conocimiento en razas de perros:
              </label>
            </div>
            <div className="space-y-2.5">
              {DOG_BREED_KNOWLEDGE_LEVELS.map((knowledge) => {
                const isSelected = dogBreedKnowledge === knowledge;
                return (
                  <button
                    key={knowledge}
                    type="button"
                    onClick={() => setDogBreedKnowledge(knowledge)}
                    className={`w-full text-left p-3.5 rounded-xl border-2 transition-all flex items-center justify-between cursor-pointer ${isSelected
                        ? 'border-blue-700 dark:border-blue-500 bg-blue-50/80 dark:bg-blue-950/60 text-blue-950 dark:text-blue-100 font-medium'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                      }`}
                  >
                    <span className="text-sm">{knowledge}</span>
                    <span className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${isSelected ? 'border-blue-700 bg-blue-700 dark:border-blue-500 dark:bg-blue-500' : 'border-slate-300 dark:border-slate-600'
                      }`}>
                      {isSelected && <span className="w-1.5 h-1.5 bg-white rounded-full" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Botón Comenzar primer bloque */}
          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={!canProceed || isLoading}
              className={`inline-flex items-center gap-2.5 px-7 py-3 rounded-xl font-medium text-sm transition-all focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 ${canProceed && !isLoading
                  ? 'bg-blue-900 hover:bg-blue-800 dark:bg-blue-800 dark:hover:bg-blue-700 text-white shadow-md active:scale-[0.99] cursor-pointer'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed'
                }`}
            >
              <span>{isLoading ? 'Cargando...' : 'Continuar'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
