import React, { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { WelcomeScreen } from './components/WelcomeScreen';
import { ConsentScreen } from './components/ConsentScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { BlockIntroScreen } from './components/BlockIntroScreen';
import { EvaluationScreen } from './components/EvaluationScreen';
import { SurveyScreen } from './components/SurveyScreen';
import { FinishedScreen } from './components/FinishedScreen';
import { AnalysisScreen } from './components/AnalysisScreen';
import { 
  AppStep, 
  AcademicLevel, 
  AIExperience, 
  DogBreedKnowledge,
  ConditionId, 
  ImageItemConfig, 
  BlockResultData,
  RawTlxSurveyData
} from './types';
import { 
  claimNextCondition, 
  saveCompleteExperimentSession 
} from './services/supabase';
import { loadSetConfig } from './services/setLoader';
import { clearAllSessionData } from './utils/sessionPersistence';
import { preloadUpcomingItems } from './utils/imagePreloader';

export const App: React.FC = () => {
  const [currentPath, setCurrentPath] = useState<string>(() => window.location.pathname);

  useEffect(() => {
    const handlePopState = () => setCurrentPath(window.location.pathname);
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateTo = (path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
      setCurrentPath(path);
    }
  };

  const isAnalysisRoute = currentPath === '/analisis' || currentPath.startsWith('/analisis/');

  // El experimento SIEMPRE inicia en 'welcome'. Si se sale o recarga la página, se pierde el progreso.
  const [step, setStep] = useState<AppStep>('welcome');
  const [isLoading, setIsLoading] = useState(false);

  // Perfil del participante (en memoria)
  const [academicLevel, setAcademicLevel] = useState<AcademicLevel | null>(null);
  const [aiExperience, setAiExperience] = useState<AIExperience | null>(null);
  const [dogBreedKnowledge, setDogBreedKnowledge] = useState<DogBreedKnowledge | null>(null);
  const [experimentId, setExperimentId] = useState<string>('');

  // Condiciones asignadas
  const [block1Condition, setBlock1Condition] = useState<ConditionId | null>(null);
  const [block2Condition, setBlock2Condition] = useState<ConditionId | null>(null);

  // Ítems de cada bloque
  const [block1Items, setBlock1Items] = useState<ImageItemConfig[]>([]);
  const [block2Items, setBlock2Items] = useState<ImageItemConfig[]>([]);

  // Resultados almacenados en memoria durante el transcurso del experimento
  const [block1Result, setBlock1Result] = useState<BlockResultData | null>(null);
  const [survey1Result, setSurvey1Result] = useState<RawTlxSurveyData | null>(null);
  const [block2Result, setBlock2Result] = useState<BlockResultData | null>(null);

  // Limpiar cualquier residuo de almacenamiento local al inicializar (solo en flujo experimental, no en /analisis)
  useEffect(() => {
    if (!isAnalysisRoute) {
      clearAllSessionData();
    }
  }, [isAnalysisRoute]);

  // Función auxiliar para parsear condición
  const parseCondition = (cond: ConditionId): { setId: 1 | 2; hasMap: boolean } => {
    const setId = cond.startsWith('set1') ? 1 : 2;
    const hasMap = cond.endsWith('con_mapa');
    return { setId, hasMap };
  };

  // Función para obtener la condición opuesta
  const getOppositeCondition = (cond: ConditionId): ConditionId => {
    switch (cond) {
      case 'set1_con_mapa':
        return 'set2_sin_mapa';
      case 'set1_sin_mapa':
        return 'set2_con_mapa';
      case 'set2_con_mapa':
        return 'set1_sin_mapa';
      case 'set2_sin_mapa':
        return 'set1_con_mapa';
    }
  };

  // Advertir al usuario antes de cerrar o recargar la pestaña en medio del experimento
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isAnalysisRoute && step !== 'welcome' && step !== 'finished') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [step, isAnalysisRoute]);

  // 1. De Welcome a Consent
  const handleEnter = () => {
    setStep('consent');
  };

  // 2. De Consent a Profile
  const handleConsentAccepted = () => {
    setStep('profile');
  };

  // 3. De Profile a Bloque 1 (reclama estrato en BD, incrementa contador en 1 y guarda en pending_experiments)
  const handleProfileSubmit = async (
    level: AcademicLevel,
    experience: AIExperience,
    breedKnowledge: DogBreedKnowledge
  ) => {
    setIsLoading(true);
    try {
      const generatedId = crypto.randomUUID();
      // Limpia pendientes expirados (>35 min), asigna estrato menos evaluado, incrementa +1 y registra en pending_experiments
      const chosenCond1 = await claimNextCondition(generatedId);
      const chosenCond2 = getOppositeCondition(chosenCond1);

      setExperimentId(generatedId);
      setAcademicLevel(level);
      setAiExperience(experience);
      setDogBreedKnowledge(breedKnowledge);
      setBlock1Condition(chosenCond1);
      setBlock2Condition(chosenCond2);

      // Cargar ítems para el bloque 1 y precargar primeras imágenes
      const { setId, hasMap } = parseCondition(chosenCond1);
      const items = await loadSetConfig(setId);
      setBlock1Items(items);
      preloadUpcomingItems(items, 0, 4, hasMap);

      setStep('block1_intro');
    } catch (err) {
      console.error('Error inicializando Bloque 1:', err);
      alert('Hubo un inconveniente al cargar el bloque. Intenta nuevamente.');
    } finally {
      setIsLoading(false);
    }
  };

  // 4. Bloque 1 finalizado -> Guardar en memoria y avanzar a Encuesta Intermedia
  const handleBlock1Complete = (blockData: BlockResultData) => {
    setBlock1Result(blockData);
    setStep('survey1');
  };

  // 5. Encuesta Intermedia enviada -> Guardar en memoria y preparar Bloque 2
  const handleSurvey1Submit = async (responses: RawTlxSurveyData) => {
    setSurvey1Result(responses);

    if (block2Condition) {
      setIsLoading(true);
      try {
        const { setId, hasMap } = parseCondition(block2Condition);
        const items = await loadSetConfig(setId);
        setBlock2Items(items);
        preloadUpcomingItems(items, 0, 4, hasMap);
        setStep('block2_intro');
      } catch (err) {
        console.error('Error cargando Bloque 2:', err);
        setStep('block2_intro');
      } finally {
        setIsLoading(false);
      }
    }
  };

  // 6. Bloque 2 finalizado -> Guardar en memoria y avanzar a Encuesta Final
  const handleBlock2Complete = (blockData: BlockResultData) => {
    setBlock2Result(blockData);
    setStep('survey2');
  };

  // 7. Encuesta Final enviada -> GUARDAR TODO EN LA BD (Única vez) y mostrar pantalla final
  const handleSurvey2Submit = async (responses: RawTlxSurveyData) => {
    setIsLoading(true);

    try {
      if (
        academicLevel &&
        aiExperience &&
        dogBreedKnowledge &&
        block1Condition &&
        block2Condition &&
        block1Result &&
        block2Result &&
        survey1Result
      ) {
        // Enviar la totalidad del estudio a la base de datos de una sola vez
        await saveCompleteExperimentSession({
          experimentId,
          academicLevel,
          aiExperience,
          dogBreedKnowledge,
          block1Condition,
          block2Condition,
          block1Result,
          block2Result,
          survey1Result,
          survey2Result: responses
        });
      }
    } catch (err) {
      console.error('Error al guardar experimento consolidado en Supabase:', err);
    } finally {
      setIsLoading(false);
      setStep('finished');
    }
  };

  const isEvaluating = !isAnalysisRoute && (step === 'block1_eval' || step === 'block2_eval');

  return (
    <div className={`min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors selection:bg-blue-100 dark:selection:bg-blue-900 ${isEvaluating ? 'h-screen overflow-hidden' : ''}`}>
      <Header />

      <main className={`flex-1 flex flex-col ${isEvaluating ? 'p-1 sm:p-2 min-h-0 overflow-hidden' : isAnalysisRoute ? 'py-4' : 'justify-center py-6'}`}>
        {isAnalysisRoute ? (
          <AnalysisScreen onBackToExperiment={() => navigateTo('/')} />
        ) : (
          <>
            {step === 'welcome' && (
          <WelcomeScreen onEnter={handleEnter} />
        )}

        {step === 'consent' && (
          <ConsentScreen onContinue={handleConsentAccepted} />
        )}

        {step === 'profile' && (
          <ProfileScreen onSubmit={handleProfileSubmit} isLoading={isLoading} />
        )}

        {step === 'block1_intro' && block1Condition && (
          <BlockIntroScreen
            blockNumber={1}
            hasMap={parseCondition(block1Condition).hasMap}
            onStart={() => setStep('block1_eval')}
          />
        )}

        {step === 'block1_eval' && block1Condition && (
          <EvaluationScreen
            blockNumber={1}
            setId={parseCondition(block1Condition).setId}
            hasMap={parseCondition(block1Condition).hasMap}
            conditionId={block1Condition}
            items={block1Items}
            onComplete={handleBlock1Complete}
            isSaving={isLoading}
          />
        )}

        {step === 'survey1' && (
          <SurveyScreen
            type="intermediate"
            blockNumber={1}
            conditionId={block1Condition || undefined}
            onSubmit={handleSurvey1Submit}
            isLoading={isLoading}
          />
        )}

        {step === 'block2_intro' && block2Condition && (
          <BlockIntroScreen
            blockNumber={2}
            hasMap={parseCondition(block2Condition).hasMap}
            onStart={() => setStep('block2_eval')}
          />
        )}

        {step === 'block2_eval' && block2Condition && (
          <EvaluationScreen
            blockNumber={2}
            setId={parseCondition(block2Condition).setId}
            hasMap={parseCondition(block2Condition).hasMap}
            conditionId={block2Condition}
            items={block2Items}
            onComplete={handleBlock2Complete}
            isSaving={isLoading}
          />
        )}

        {step === 'survey2' && (
          <SurveyScreen
            type="final"
            blockNumber={2}
            conditionId={block2Condition || undefined}
            onSubmit={handleSurvey2Submit}
            isLoading={isLoading}
          />
        )}

            {step === 'finished' && (
              <FinishedScreen
                experimentId={experimentId}
                block1Result={block1Result}
                block2Result={block2Result}
              />
            )}
          </>
        )}
      </main>

      {!isEvaluating && (
        <footer className="py-4 text-center text-xs text-slate-400 dark:text-slate-500 border-t border-slate-200/60 dark:border-slate-800 bg-white dark:bg-slate-950 transition-colors">
          Plataforma Experimental · Escuela de Ingeniería Informática · Universidad de Valparaíso
        </footer>
      )}
    </div>
  );
};
