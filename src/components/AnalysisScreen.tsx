import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Download,
  FileJson,
  Filter,
  Layers,
  RefreshCw,
  ShieldAlert,
  Table2
} from 'lucide-react';
import { fetchAllExperimentBundles } from '../services/supabase';
import { ExperimentSequence, Stratum, WideExperimentRow } from '../types';
import { consolidateExperimentsWide, exportWideRowsToCsv } from '../utils/analysis';
import { STRATA } from '../utils/metrics';
import { applyHolmBonferroni, runPairedTests, PairedTestResult } from '../utils/stats';

interface Props {
  onBackToExperiment: () => void;
}

const STRATUM_LABELS: Record<Stratum, { title: string; desc: string }> = {
  cr_mr: { title: 'cr_mr', desc: 'Clase correcta · Mapa correcto (Aceptar)' },
  cr_mw: { title: 'cr_mw', desc: 'Clase correcta · Mapa atajo/erróneo (Rechazar)' },
  cw_mr: { title: 'cw_mr', desc: 'Clase errónea · Mapa correcto (Rechazar)' },
  cw_mw: { title: 'cw_mw', desc: 'Clase errónea · Mapa erróneo (Rechazar)' }
};

function formatNum(val: number | null | undefined, suffix = ''): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  return `${val}${suffix}`;
}

function formatSigned(val: number | null | undefined, suffix = ''): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val}${suffix}`;
}

function formatP(p: number | null | undefined): string {
  if (p === null || p === undefined || Number.isNaN(p)) return '—';
  if (p < 0.001) return '< 0.001';
  return p.toFixed(4);
}

function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const AnalysisScreen: React.FC<Props> = ({ onBackToExperiment }) => {
  const [rows, setRows] = useState<WideExperimentRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [onlyPaired, setOnlyPaired] = useState(true);
  const [onlyLegitimate, setOnlyLegitimate] = useState(true);
  const [sequenceFilter, setSequenceFilter] = useState<'all' | ExperimentSequence>('all');
  const [activeTab, setActiveTab] = useState<'hypotheses' | 'strata' | 'table'>('hypotheses');

  const loadData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const bundles = await fetchAllExperimentBundles();
      const wide = consolidateExperimentsWide(bundles);
      setRows(wide);
    } catch (err: any) {
      console.error('Error cargando datos de análisis:', err);
      setError(err?.message || 'No se pudieron cargar los datos del experimento.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredRows = useMemo(() => {
    return rows.filter(r => {
      if (onlyPaired && !r.is_paired_complete) return false;
      if (onlyLegitimate && !r.es_legitimo) return false;
      if (sequenceFilter !== 'all' && r.secuencia !== sequenceFilter) return false;
      return true;
    });
  }, [rows, onlyPaired, onlyLegitimate, sequenceFilter]);

  // Paired rows for statistical tests (require both A and B)
  const pairedRows = useMemo(
    () => filteredRows.filter(r => r.is_paired_complete && r.block_A && r.block_B),
    [filteredRows]
  );

  // Sample summary counts
  const summaryCounts = useMemo(() => {
    const total = rows.length;
    const pairedAll = rows.filter(r => r.is_paired_complete).length;
    const legitPaired = rows.filter(r => r.is_paired_complete && r.es_legitimo).length;
    const seqAB = pairedRows.filter(r => r.secuencia === 'sin_mapa->con_mapa').length;
    const seqBA = pairedRows.filter(r => r.secuencia === 'con_mapa->sin_mapa').length;
    return { total, pairedAll, legitPaired, seqAB, seqBA };
  }, [rows, pairedRows]);

  // Hypothesis tests H1, H2, H3 with Holm correction (k=3, alpha=0.05)
  const hypotheses = useMemo(() => {
    const aAcc = pairedRows.map(r => r.block_A!.metrics.exactitud_global);
    const bAcc = pairedRows.map(r => r.block_B!.metrics.exactitud_global);
    const tH1 = runPairedTests(aAcc, bAcc);

    const aShortcut = pairedRows.map(r => r.block_A!.metrics.exactitud_atajos);
    const bShortcut = pairedRows.map(r => r.block_B!.metrics.exactitud_atajos);
    const tH2 = runPairedTests(aShortcut, bShortcut);

    const aLat = pairedRows.map(r => r.block_A!.metrics.mediana_latencia_ms);
    const bLat = pairedRows.map(r => r.block_B!.metrics.mediana_latencia_ms);
    const tH3 = runPairedTests(aLat, bLat);

    // One-sided p-values: H1 (B > A), H2 (B > A), H3 (B != A or B > A / B < A; we expose two-sided & one-sided)
    const rawPT = [tH1.pValueT_oneSidedGreater, tH2.pValueT_oneSidedGreater, tH3.pValueT_twoSided];
    const holmPT = applyHolmBonferroni(rawPT);

    const rawPW = [tH1.pValueWilcoxon_oneSidedGreater, tH2.pValueWilcoxon_oneSidedGreater, tH3.pValueWilcoxon_twoSided];
    const holmPW = applyHolmBonferroni(rawPW);

    return [
      {
        id: 'H1' as const,
        title: 'H1: Exactitud Global (Con mapa − Sin mapa)',
        hypothesis: 'Unilateral (Con mapa > Sin mapa)',
        unit: '%',
        test: tH1,
        rawPT: rawPT[0],
        holmPT: holmPT[0],
        rawPW: rawPW[0],
        holmPW: holmPW[0]
      },
      {
        id: 'H2' as const,
        title: 'H2: Detección de Atajos cr_mw (Con mapa − Sin mapa)',
        hypothesis: 'Unilateral (Con mapa > Sin mapa)',
        unit: '%',
        test: tH2,
        rawPT: rawPT[1],
        holmPT: holmPT[1],
        rawPW: rawPW[1],
        holmPW: holmPW[1]
      },
      {
        id: 'H3' as const,
        title: 'H3: Mediana de Latencia por Ítem (Con mapa − Sin mapa)',
        hypothesis: 'Bilateral (Con mapa ≠ Sin mapa)',
        unit: ' ms',
        test: tH3,
        rawPT: rawPT[2],
        holmPT: holmPT[2],
        rawPW: rawPW[2],
        holmPW: holmPW[2]
      }
    ];
  }, [pairedRows]);

  // Exploratory: Total time & Raw NASA-TLX + subscales
  const tlxTests = useMemo(() => {
    const tlxRows = pairedRows.filter(r => r.block_A?.tlx && r.block_B?.tlx);
    const extract = (fn: (r: WideExperimentRow) => [number, number]): PairedTestResult => {
      const aVals: number[] = [];
      const bVals: number[] = [];
      for (const r of tlxRows) {
        const [a, b] = fn(r);
        aVals.push(a);
        bVals.push(b);
      }
      return runPairedTests(aVals, bVals);
    };

    return [
      { label: 'Raw NASA-TLX Global', unit: '', test: extract(r => [r.block_A!.tlx!.raw_tlx_score, r.block_B!.tlx!.raw_tlx_score]) },
      { label: 'Demanda Mental', unit: '', test: extract(r => [r.block_A!.tlx!.demanda_mental, r.block_B!.tlx!.demanda_mental]) },
      { label: 'Demanda Física', unit: '', test: extract(r => [r.block_A!.tlx!.demanda_fisica, r.block_B!.tlx!.demanda_fisica]) },
      { label: 'Demanda Temporal', unit: '', test: extract(r => [r.block_A!.tlx!.demanda_temporal, r.block_B!.tlx!.demanda_temporal]) },
      { label: 'Rendimiento Invertido (100 - R)', unit: '', test: extract(r => [r.block_A!.tlx!.rendimiento_invertido, r.block_B!.tlx!.rendimiento_invertido]) },
      { label: 'Esfuerzo', unit: '', test: extract(r => [r.block_A!.tlx!.esfuerzo, r.block_B!.tlx!.esfuerzo]) },
      { label: 'Nivel de Frustración', unit: '', test: extract(r => [r.block_A!.tlx!.nivel_frustracion, r.block_B!.tlx!.nivel_frustracion]) }
    ];
  }, [pairedRows]);

  const totalTimeTest = useMemo(() => {
    return runPairedTests(
      pairedRows.map(r => r.block_A!.total_time_ms),
      pairedRows.map(r => r.block_B!.total_time_ms)
    );
  }, [pairedRows]);

  // Exploratory: Order / Sequence effect (Sin mapa -> Con mapa vs Con mapa -> Sin mapa)
  const sequenceAnalysis = useMemo(() => {
    const ab = pairedRows.filter(r => r.secuencia === 'sin_mapa->con_mapa');
    const ba = pairedRows.filter(r => r.secuencia === 'con_mapa->sin_mapa');

    const avg = (arr: Array<number | null>): number | null => {
      const valid = arr.filter((v): v is number => v !== null && !Number.isNaN(v));
      if (valid.length === 0) return null;
      return Number((valid.reduce((s, v) => s + v, 0) / valid.length).toFixed(2));
    };

    return {
      abCount: ab.length,
      baCount: ba.length,
      abDeltaExac: avg(ab.map(r => r.deltas.delta_exactitud_global)),
      baDeltaExac: avg(ba.map(r => r.deltas.delta_exactitud_global)),
      abDeltaAtajos: avg(ab.map(r => r.deltas.delta_exactitud_atajos)),
      baDeltaAtajos: avg(ba.map(r => r.deltas.delta_exactitud_atajos)),
      abDeltaLat: avg(ab.map(r => r.deltas.delta_mediana_latencia_ms)),
      baDeltaLat: avg(ba.map(r => r.deltas.delta_mediana_latencia_ms)),
      abDeltaTlx: avg(ab.map(r => r.deltas.delta_raw_tlx_score)),
      baDeltaTlx: avg(ba.map(r => r.deltas.delta_raw_tlx_score))
    };
  }, [pairedRows]);

  // Per-stratum aggregated paired tests
  const stratumTests = useMemo(() => {
    return STRATA.map(estrato => {
      const accTest = runPairedTests(
        pairedRows.map(r => r.block_A!.metrics.por_estrato[estrato].tasa_acierto),
        pairedRows.map(r => r.block_B!.metrics.por_estrato[estrato].tasa_acierto)
      );
      const medLatTest = runPairedTests(
        pairedRows.map(r => r.block_A!.metrics.por_estrato[estrato].mediana_latencia_ms),
        pairedRows.map(r => r.block_B!.metrics.por_estrato[estrato].mediana_latencia_ms)
      );
      const avgLatTest = runPairedTests(
        pairedRows.map(r => r.block_A!.metrics.por_estrato[estrato].promedio_latencia_ms),
        pairedRows.map(r => r.block_B!.metrics.por_estrato[estrato].promedio_latencia_ms)
      );
      return { estrato, accTest, medLatTest, avgLatTest };
    });
  }, [pairedRows]);

  const handleExportCsv = () => {
    const csv = exportWideRowsToCsv(filteredRows);
    const dateStr = new Date().toISOString().slice(0, 10);
    downloadFile(csv, `experimento_gradcam_ancho_${dateStr}.csv`, 'text/csv;charset=utf-8;');
  };

  const handleExportJson = () => {
    const payload = {
      exported_at: new Date().toISOString(),
      filters: { onlyPaired, onlyLegitimate, sequenceFilter },
      summary: summaryCounts,
      hypotheses_holm_k3_alpha005: hypotheses,
      exploratory_tlx: tlxTests,
      exploratory_sequence: sequenceAnalysis,
      strata_paired: stratumTests,
      participants_wide: filteredRows
    };
    const dateStr = new Date().toISOString().slice(0, 10);
    downloadFile(JSON.stringify(payload, null, 2), `experimento_gradcam_analisis_${dateStr}.json`, 'application/json;charset=utf-8;');
  };

  return (
    <div className="max-w-7xl mx-auto w-full px-4 py-6 space-y-6">
      {/* Top Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBackToExperiment}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Volver al experimento
            </button>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
              /analisis
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-blue-600 dark:text-blue-400" />
            Consolidación y Análisis Estadístico (Stanford Dogs · Grad-CAM)
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Diseño intra-sujeto (Con mapa Grad-CAM vs. Sin mapa) · 4 estratos · Raw NASA-TLX · Corrección de Holm (k=3, α=0.05)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRows.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV (Ancho)
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            disabled={filteredRows.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <FileJson className="w-3.5 h-3.5" />
            Exportar JSON
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
            <Filter className="w-4 h-4 text-slate-400" />
            Filtros de muestra:
          </span>

          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={onlyPaired}
              onChange={e => setOnlyPaired(e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            Solo pareados completos (Sin mapa y Con mapa)
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={onlyLegitimate}
              onChange={e => setOnlyLegitimate(e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            Solo sesiones legítimas
          </label>

          <div className="flex items-center gap-2">
            <span className="text-slate-500 dark:text-slate-400">Secuencia:</span>
            <select
              value={sequenceFilter}
              onChange={e => setSequenceFilter(e.target.value as 'all' | ExperimentSequence)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs text-slate-800 dark:text-slate-200"
            >
              <option value="all">Todas</option>
              <option value="sin_mapa->con_mapa">Sin mapa → Con mapa</option>
              <option value="con_mapa->sin_mapa">Con mapa → Sin mapa</option>
            </select>
          </div>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
          Mostrando <strong>{filteredRows.length}</strong> de {summaryCounts.total} registros ({summaryCounts.seqAB} Sin→Con · {summaryCounts.seqBA} Con→Sin)
        </div>
      </div>

      {error && (
        <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-xl p-4 text-sm text-red-700 dark:text-red-300 flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">N Pareado (Filtrado)</div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">{pairedRows.length}</div>
          <div className="text-[11px] text-slate-400 mt-1">
            Legítimos pareados totales: {summaryCounts.legitPaired} / {summaryCounts.pairedAll}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Δ Exactitud Global (Con − Sin mapa)</div>
          <div className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-1">
            {pairedRows.length > 0 ? formatSigned(hypotheses[0].test.statsDelta.mean, '%') : '—'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Mediana Δ: {pairedRows.length > 0 ? formatSigned(hypotheses[0].test.statsDelta.median, '%') : '—'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Δ Atajos cr_mw (Con − Sin mapa)</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {pairedRows.length > 0 ? formatSigned(hypotheses[1].test.statsDelta.mean, '%') : '—'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Mediana Δ: {pairedRows.length > 0 ? formatSigned(hypotheses[1].test.statsDelta.median, '%') : '—'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Δ Mediana Latencia / Δ TLX (Con − Sin)</div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-1">
            {pairedRows.length > 0 ? formatSigned(hypotheses[2].test.statsDelta.mean, ' ms') : '—'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Δ Raw TLX: {tlxTests[0].test.n > 0 ? formatSigned(tlxTests[0].test.statsDelta.mean) : '—'}
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('hypotheses')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            activeTab === 'hypotheses'
              ? 'bg-blue-600 text-white'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          Hipótesis (Holm k=3) y Exploratorio
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('strata')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            activeTab === 'strata'
              ? 'bg-blue-600 text-white'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <Layers className="w-4 h-4" />
          Desglose por Estrato (4 estratos)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('table')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            activeTab === 'table'
              ? 'bg-blue-600 text-white'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <Table2 className="w-4 h-4" />
          Tabla Ancha por Participante ({filteredRows.length})
        </button>
      </div>

      {/* Tab Content */}
      {isLoading ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center text-sm text-slate-500">
          Cargando y consolidando sesiones experimentales...
        </div>
      ) : activeTab === 'hypotheses' ? (
        <div className="space-y-6">
          {/* Confirmatory H1, H2, H3 */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Contraste Confirmatorio (H1, H2, H3) con Corrección de Holm-Bonferroni (k=3, α=0.05)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Comparación pareada intra-sujeto: Con mapa Grad-CAM vs. Sin mapa (Δ = Con mapa − Sin mapa).
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 uppercase">
                  <tr>
                    <th className="px-4 py-3">Hipótesis</th>
                    <th className="px-4 py-3">N</th>
                    <th className="px-4 py-3">Sin mapa (Media±DE / Med)</th>
                    <th className="px-4 py-3">Con mapa (Media±DE / Med)</th>
                    <th className="px-4 py-3">Δ (Con − Sin)</th>
                    <th className="px-4 py-3">t-pareada (p / p_Holm)</th>
                    <th className="px-4 py-3">Wilcoxon (W / p / p_Holm)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {hypotheses.map(h => {
                    const sigT = h.holmPT !== null && h.holmPT < 0.05;
                    const sigW = h.holmPW !== null && h.holmPW < 0.05;
                    return (
                      <tr key={h.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900 dark:text-white">{h.title}</div>
                          <div className="text-[11px] text-slate-400">{h.hypothesis}</div>
                        </td>
                        <td className="px-4 py-3 font-mono">{h.test.n}</td>
                        <td className="px-4 py-3 font-mono">
                          {h.test.n > 0 ? `${h.test.statsA.mean}±${h.test.statsA.sd}${h.unit} / ${h.test.statsA.median}${h.unit}` : '—'}
                        </td>
                        <td className="px-4 py-3 font-mono">
                          {h.test.n > 0 ? `${h.test.statsB.mean}±${h.test.statsB.sd}${h.unit} / ${h.test.statsB.median}${h.unit}` : '—'}
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-blue-600 dark:text-blue-400">
                          {h.test.n > 0 ? `${formatSigned(h.test.statsDelta.mean, h.unit)} (Med: ${formatSigned(h.test.statsDelta.median, h.unit)})` : '—'}
                        </td>
                        <td className="px-4 py-3 font-mono">
                          <div>t={h.test.tStat ?? '—'}</div>
                          <div>p={formatP(h.rawPT)} · <span className={sigT ? 'text-emerald-600 font-bold' : ''}>p_H={formatP(h.holmPT)}</span></div>
                        </td>
                        <td className="px-4 py-3 font-mono">
                          <div>W={h.test.wilcoxonW ?? '—'}</div>
                          <div>p={formatP(h.rawPW)} · <span className={sigW ? 'text-emerald-600 font-bold' : ''}>p_H={formatP(h.holmPW)}</span></div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Exploratory: Total Time & Raw NASA-TLX */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Exploratorio: Carga Cognitiva Raw NASA-TLX (Con mapa − Sin mapa)
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 uppercase">
                    <tr>
                      <th className="px-4 py-2.5">Dimensión</th>
                      <th className="px-4 py-2.5">Sin mapa (Media)</th>
                      <th className="px-4 py-2.5">Con mapa (Media)</th>
                      <th className="px-4 py-2.5">Δ (Con − Sin)</th>
                      <th className="px-4 py-2.5">p (t / W)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {tlxTests.map(item => (
                      <tr key={item.label}>
                        <td className="px-4 py-2.5 font-medium text-slate-800 dark:text-slate-200">{item.label}</td>
                        <td className="px-4 py-2.5 font-mono">{item.test.n > 0 ? item.test.statsA.mean : '—'}</td>
                        <td className="px-4 py-2.5 font-mono">{item.test.n > 0 ? item.test.statsB.mean : '—'}</td>
                        <td className="px-4 py-2.5 font-mono font-bold text-blue-600 dark:text-blue-400">
                          {item.test.n > 0 ? formatSigned(item.test.statsDelta.mean) : '—'}
                        </td>
                        <td className="px-4 py-2.5 font-mono">
                          {formatP(item.test.pValueT_twoSided)} / {formatP(item.test.pValueWilcoxon_twoSided)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Exploratory: Sequence / Order & Total Time */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Exploratorio: Efecto de Orden / Secuencia (Sin→Con vs. Con→Sin) y Tiempo Total
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Verifica balanceo de diseño cruzado y posibles efectos de aprendizaje o fatiga según el orden de exposición.
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 uppercase">
                    <tr>
                      <th className="px-3 py-2">Métrica Δ (Con − Sin)</th>
                      <th className="px-3 py-2">Sin mapa → Con mapa (n={sequenceAnalysis.abCount})</th>
                      <th className="px-3 py-2">Con mapa → Sin mapa (n={sequenceAnalysis.baCount})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
                    <tr>
                      <td className="px-3 py-2 font-sans font-medium">Δ Exactitud Global</td>
                      <td className="px-3 py-2">{formatSigned(sequenceAnalysis.abDeltaExac, '%')}</td>
                      <td className="px-3 py-2">{formatSigned(sequenceAnalysis.baDeltaExac, '%')}</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans font-medium">Δ Atajos (cr_mw)</td>
                      <td className="px-3 py-2">{formatSigned(sequenceAnalysis.abDeltaAtajos, '%')}</td>
                      <td className="px-3 py-2">{formatSigned(sequenceAnalysis.baDeltaAtajos, '%')}</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans font-medium">Δ Mediana Latencia</td>
                      <td className="px-3 py-2">{formatSigned(sequenceAnalysis.abDeltaLat, ' ms')}</td>
                      <td className="px-3 py-2">{formatSigned(sequenceAnalysis.baDeltaLat, ' ms')}</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans font-medium">Δ Raw NASA-TLX</td>
                      <td className="px-3 py-2">{formatSigned(sequenceAnalysis.abDeltaTlx)}</td>
                      <td className="px-3 py-2">{formatSigned(sequenceAnalysis.baDeltaTlx)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap justify-between gap-2">
                <span>
                  <strong>Tiempo total de bloque (ΔTiempo_total_ms):</strong>{' '}
                  {totalTimeTest.n > 0 ? formatSigned(totalTimeTest.statsDelta.mean, ' ms') : '—'}
                </span>
                <span className="font-mono text-slate-400">
                  p_t={formatP(totalTimeTest.pValueT_twoSided)} · p_W={formatP(totalTimeTest.pValueWilcoxon_twoSided)}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : activeTab === 'strata' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Desglose Pareado por Estrato (cr_mr, cr_mw, cw_mr, cw_mw)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Tasa de decisión correcta, mediana y promedio de latencia por estrato: Con mapa Grad-CAM vs. Sin mapa.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 uppercase">
                <tr>
                  <th className="px-4 py-3">Estrato</th>
                  <th className="px-4 py-3">Sin mapa</th>
                  <th className="px-4 py-3">Con mapa</th>
                  <th className="px-4 py-3">Δ Acierto (Con − Sin)</th>
                  <th className="px-4 py-3">Mediana Lat. Sin / Con (Δ)</th>
                  <th className="px-4 py-3">Promedio Lat. Sin / Con (Δ)</th>
                  <th className="px-4 py-3">p_t / p_W (Acierto)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {stratumTests.map(({ estrato, accTest, medLatTest, avgLatTest }) => (
                  <tr key={estrato} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-slate-900 dark:text-white">{STRATUM_LABELS[estrato].title}</div>
                      <div className="text-[11px] text-slate-400">{STRATUM_LABELS[estrato].desc}</div>
                    </td>
                    <td className="px-4 py-3 font-mono">{accTest.n > 0 ? `${accTest.statsA.mean}%` : '—'}</td>
                    <td className="px-4 py-3 font-mono">{accTest.n > 0 ? `${accTest.statsB.mean}%` : '—'}</td>
                    <td className="px-4 py-3 font-mono font-bold text-blue-600 dark:text-blue-400">
                      {accTest.n > 0 ? formatSigned(accTest.statsDelta.mean, '%') : '—'}
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {medLatTest.n > 0
                        ? `${medLatTest.statsA.mean} / ${medLatTest.statsB.mean} ms (${formatSigned(medLatTest.statsDelta.mean)})`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {avgLatTest.n > 0
                        ? `${avgLatTest.statsA.mean} / ${avgLatTest.statsB.mean} ms (${formatSigned(avgLatTest.statsDelta.mean)})`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {formatP(accTest.pValueT_twoSided)} / {formatP(accTest.pValueWilcoxon_twoSided)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Consolidación Ancha por Participante (1 fila = 1 experiment_id)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Para ver todas las columnas por estrato y subescalas TLX individuales, utiliza "Exportar CSV (Ancho)" o "Exportar JSON".
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 uppercase">
                <tr>
                  <th className="px-3 py-3">ID</th>
                  <th className="px-3 py-3">Sec.</th>
                  <th className="px-3 py-3">Estado</th>
                  <th className="px-3 py-3">Perfil</th>
                  <th className="px-3 py-3">Sin mapa: Exac / cr_mw / Med / TLX</th>
                  <th className="px-3 py-3">Con mapa: Exac / cr_mw / Med / TLX</th>
                  <th className="px-3 py-3">ΔExac (Con−Sin)</th>
                  <th className="px-3 py-3">Δcr_mw (Con−Sin)</th>
                  <th className="px-3 py-3">ΔMediana_ms</th>
                  <th className="px-3 py-3">ΔTiempo_ms</th>
                  <th className="px-3 py-3">ΔRaw_TLX</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-8 text-center text-slate-400">
                      No hay registros que coincidan con los filtros seleccionados.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map(r => (
                    <tr key={r.experiment_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-2.5 font-mono text-[11px]" title={r.experiment_id}>
                        {r.experiment_id.slice(0, 8)}…
                      </td>
                      <td className="px-3 py-2.5 font-mono font-semibold">{r.secuencia}</td>
                      <td className="px-3 py-2.5">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          r.es_legitimo
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                        }`}>
                          {r.es_legitimo ? 'Legítimo' : 'Ilegítimo'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 max-w-[180px] truncate" title={`${r.academic_level} · ${r.ai_experience}`}>
                        {r.academic_level}
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        {r.block_A
                          ? `${r.block_A.metrics.exactitud_global}% / ${r.block_A.metrics.exactitud_atajos}% / ${r.block_A.metrics.mediana_latencia_ms}ms / ${formatNum(r.block_A.tlx?.raw_tlx_score)}`
                          : '—'}
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        {r.block_B
                          ? `${r.block_B.metrics.exactitud_global}% / ${r.block_B.metrics.exactitud_atajos}% / ${r.block_B.metrics.mediana_latencia_ms}ms / ${formatNum(r.block_B.tlx?.raw_tlx_score)}`
                          : '—'}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold text-blue-600 dark:text-blue-400">
                        {formatSigned(r.deltas.delta_exactitud_global, '%')}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {formatSigned(r.deltas.delta_exactitud_atajos, '%')}
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        {formatSigned(r.deltas.delta_mediana_latencia_ms, 'ms')}
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        {formatSigned(r.deltas.delta_total_time_ms, 'ms')}
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        {formatSigned(r.deltas.delta_raw_tlx_score)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
