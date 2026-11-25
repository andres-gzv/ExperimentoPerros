import React, { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { WelcomeScreen } from './components/WelcomeScreen';
import { ConsentScreen } from './components/ConsentScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { BlockIntroScreen } from './components/BlockIntroScreen';
import { EvaluationScreen } from './components/EvaluationScreen';
import { SurveyScreen } from './components/SurveyScreen';
import { FinishedScreen } from './components/FinishedScreen';
import { 
  AppStep, 
  AcademicLevel, 
  AIExperience, 
  ConditionId, 
  ImageItemConfig, 
  BlockResultData,
  RawTlxSurveyData
} from './types';
import { 
  getLeastTestedCondition, 
  createExperiment, 
  saveBlockResult, 
  saveSurveyResponse, 
  completeExperiment 
} from './services/supabase';
import { loadSetConfig } from './services/setLoader';
import { logBlockDataToConsole, logSurveyDataToConsole } from './utils/debugLogger';
import { 
  loadSession, 
  saveSession, 
  clearAllSessionData 
} from './utils/sessionPersistence';
import { preloadUpcomingItems } from './utils/imagePreloader';

export const App: React.FC = () => {
  // Inicializar estado reanudando sesión guardada si existe y no estaba terminada
  const [step, setStep] = useState<AppStep>(() => {
    const saved = loadSession();
    return saved?.step && saved.step !== 'finished' ? saved.step : 'welcome';
  });
  const [isLoading, setIsLoading] = useState(false);

  // Datos de la sesión del experimento
  const [experimentId, setExperimentId] = useState<string>(() => {
    const saved = loadSession();
    return saved?.experimentId || '';
  });
  const [block1Condition, setBlock1Condition] = useState<ConditionId | null>(() => {
    const saved = loadSession();
    return saved?.block1Condition || null;
  });
  const [block2Condition, setBlock2Condition] = useState<ConditionId | null>(() => {
    const saved = loadSession();
    return saved?.block2Condition || null;
  });

  // Ítems cargados para cada bloque
  const [block1Items, setBlock1Items] = useState<ImageItemConfig[]>(() => {
    const saved = loadSession();
    return saved?.block1Items || [];
  });
  const [block2Items, setBlock2Items] = useState<ImageItemConfig[]>(() => {
    const saved = loadSession();
    return saved?.block2Items || [];
  });

  // Aviso visual temporal si la sesión fue reanudada
  const [resumedBanner, setResumedBanner] = useState<boolean>(() => {
    const saved = loadSession();
    return !!(saved && saved.step !== 'welcome' && saved.step !== 'finished');
  });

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

  // Guardar automáticamente el estado de la sesión ante cualquier cambio
  useEffect(() => {
    if (step === 'welcome' || step === 'finished') {
      clearAllSessionData();
    } else {
      saveSession({
        step,
        experimentId,
        block1Condition,
        block2Condition,
        block1Items,
        block2Items
      });
    }
  }, [step, experimentId, block1Condition, block2Condition, block1Items, block2Items]);

  // Si se reanudó la sesión y faltaban ítems en memoria, cargarlos según la condición
  useEffect(() => {
    const restoreItemsIfNeeded = async () => {
      if (block1Condition && block1Items.length === 0) {
        const { setId, hasMap } = parseCondition(block1Condition);
        const items = await loadSetConfig(setId);
        setBlock1Items(items);
        preloadUpcomingItems(items, 0, 4, hasMap);
      }
      if (block2Condition && block2Items.length === 0) {
        const { setId, hasMap } = parseCondition(block2Condition);
        const items = await loadSetConfig(setId);
        setBlock2Items(items);
        preloadUpcomingItems(items, 0, 4, hasMap);
      }
    };
    restoreItemsIfNeeded();
  }, [block1Condition, block2Condition, block1Items.length, block2Items.length]);

  // Advertencia al usuario antes de cerrar o recargar la pestaña en medio del experimento
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (step !== 'welcome' && step !== 'finished') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [step]);

  // Auto-ocultar aviso de sesión recuperada tras 4 segundos
  useEffect(() => {
    if (resumedBanner) {
      const timer = setTimeout(() => setResumedBanner(false), 4000);
      return () => clearTimeout(timer);
    }
  }, [resumedBanner]);

  // 1. De Welcome a Consent
  const handleEnter = () => {
    clearAllSessionData();
    setStep('consent');
  };

  // 2. De Consent a Profile
  const handleConsentAccepted = () => {
    setStep('profile');
  };

  // 3. De Profile a Bloque 1
  const handleProfileSubmit = async (
    academicLevel: AcademicLevel,
    aiExperience: AIExperience
  ) => {
    setIsLoading(true);
    try {
      // 1. Obtener condición con menos pruebas de la base de datos
      const chosenCond1 = await getLeastTestedCondition();
      const chosenCond2 = getOppositeCondition(chosenCond1);

      setBlock1Condition(chosenCond1);
      setBlock2Condition(chosenCond2);

      // 2. Registrar experimento en Supabase y obtener ID
      const expId = await createExperiment(academicLevel, aiExperience);
      setExperimentId(expId);

      // 3. Cargar ítems para el bloque 1 y precargar primeras imágenes
      const { setId, hasMap } = parseCondition(chosenCond1);
      const items = await loadSetConfig(setId);
      setBlock1Items(items);
      preloadUpcomingItems(items, 0, 4, hasMap);

      setStep('block1_intro');
    } catch (err) {
      console.error('Error iniciando experimento:', err);
      alert('Hubo un inconveniente al inicializar el bloque. Intenta nuevamente.');
    } finally {
      setIsLoading(false);
    }
  };

  // 4. Bloque 1 finalizado -> Guardar inmediatamente y pasar a Cuestionario Intermedio
  const handleBlock1Complete = async (blockData: BlockResultData) => {
    // Mostrar en consola los datos que se van a almacenar en la BD
    logBlockDataToConsole(experimentId, blockData);

    setIsLoading(true);
    try {
      await saveBlockResult(experimentId, blockData);
      setStep('survey1');
    } catch (err) {
      console.error('Error guardando bloque 1:', err);
      // Continuar para no bloquear al usuario
      setStep('survey1');
    } finally {
      setIsLoading(false);
    }
  };

  // 5. Cuestionario intermedio enviado -> Guardar inmediatamente y pasar a Bloque 2
  const handleSurvey1Submit = async (responses: RawTlxSurveyData) => {
    // Mostrar en consola los datos de la encuesta Raw TLX a almacenar
    logSurveyDataToConsole(experimentId, responses);

    setIsLoading(true);
    try {
      await saveSurveyResponse(experimentId, 'intermediate', responses);

      if (block2Condition) {
        const { setId, hasMap } = parseCondition(block2Condition);
        const items = await loadSetConfig(setId);
        setBlock2Items(items);
        preloadUpcomingItems(items, 0, 4, hasMap);
        setStep('block2_intro');
      }
    } catch (err) {
      console.error('Error procesando encuesta 1:', err);
      setStep('block2_intro');
    } finally {
      setIsLoading(false);
    }
  };

  // 6. Bloque 2 finalizado -> Guardar inmediatamente y pasar a Cuestionario Final
  const handleBlock2Complete = async (blockData: BlockResultData) => {
    // Mostrar en consola los datos que se van a almacenar en la BD
    logBlockDataToConsole(experimentId, blockData);

    setIsLoading(true);
    try {
      await saveBlockResult(experimentId, blockData);
      setStep('survey2');
    } catch (err) {
      console.error('Error guardando bloque 2:', err);
      // Continuar para no bloquear al usuario
      setStep('survey2');
    } finally {
      setIsLoading(false);
    }
  };

  // 7. Cuestionario final enviado -> Guardar, marcar completado y mostrar Agradecimiento
  const handleSurvey2Submit = async (responses: RawTlxSurveyData) => {
    // Mostrar en consola los datos de la encuesta Raw TLX a almacenar
    logSurveyDataToConsole(experimentId, responses);

    setIsLoading(true);
    try {
      await saveSurveyResponse(experimentId, 'final', responses);
      await completeExperiment(experimentId);
      setStep('finished');
    } catch (err) {
      console.error('Error finalizando experimento:', err);
      setStep('finished');
    } finally {
      setIsLoading(false);
    }
  };


  const isEvaluating = step === 'block1_eval' || step === 'block2_eval';

  return (
    <div className={`min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors selection:bg-blue-100 dark:selection:bg-blue-900 ${isEvaluating ? 'h-screen overflow-hidden' : ''}`}>
      <Header />

      {resumedBanner && (
        <div className="fixed top-14 right-4 z-50 bg-blue-600/95 backdrop-blur-xs text-white text-xs px-3.5 py-2 rounded-lg shadow-lg flex items-center gap-2 border border-blue-400/30">
          <span>🔄 Sesión reanudada en el punto donde quedaste.</span>
          <button 
            onClick={() => setResumedBanner(false)}
            className="ml-1 text-white/80 hover:text-white text-sm font-bold"
            title="Cerrar aviso"
          >
            ×
          </button>
        </div>
      )}

      <main className={`flex-1 flex flex-col ${isEvaluating ? 'p-1 sm:p-2 min-h-0 overflow-hidden' : 'justify-center py-6'}`}>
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
          />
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
