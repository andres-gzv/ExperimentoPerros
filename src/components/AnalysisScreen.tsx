import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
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
import { computeDescriptiveStats, DescriptiveStats } from '../utils/stats';

interface Props {
  onBackToExperiment: () => void;
}

const STRATUM_LABELS: Record<Stratum, { title: string; desc: string }> = {
  cr_mr: { title: 'cr_mr', desc: 'Clase correcta · Mapa coherente -> Aceptar' },
  cr_mw: { title: 'cr_mw', desc: 'Clase correcta · Mapa atajo/incoherente -> Rechazar' },
  cw_mr: { title: 'cw_mr', desc: 'Clase incorrecta · Mapa coherente -> Rechazar' },
  cw_mw: { title: 'cw_mw', desc: 'Clase incorrecta · Mapa incoherente -> Rechazar' }
};

function formatFixed2(val: number | null | undefined, suffix = ''): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  return `${val.toFixed(2)}${suffix}`;
}

function formatSigned2(val: number | null | undefined, suffix = ''): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(2)}${suffix}`;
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

interface PairedMetricSummary {
  n: number;
  sinMapa: DescriptiveStats;
  conMapa: DescriptiveStats;
  delta: DescriptiveStats;
}

function summarizePair(valuesSin: number[], valuesCon: number[]): PairedMetricSummary {
  const n = Math.min(valuesSin.length, valuesCon.length);
  const a = valuesSin.slice(0, n);
  const b = valuesCon.slice(0, n);
  const d = a.map((v, i) => Number((b[i] - v).toFixed(2)));
  return {
    n,
    sinMapa: computeDescriptiveStats(a),
    conMapa: computeDescriptiveStats(b),
    delta: computeDescriptiveStats(d)
  };
}

export const AnalysisScreen: React.FC<Props> = ({ onBackToExperiment }) => {
  const [rows, setRows] = useState<WideExperimentRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [onlyPaired, setOnlyPaired] = useState(true);
  const [onlyLegitimate, setOnlyLegitimate] = useState(true);
  const [sequenceFilter, setSequenceFilter] = useState<'all' | ExperimentSequence>('all');
  const [activeTab, setActiveTab] = useState<'metrics' | 'table'>('metrics');

  const loadData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const bundles = await fetchAllExperimentBundles();
      const wide = consolidateExperimentsWide(bundles);
      setRows(wide);
    } catch (err: any) {
      console.error('Error cargando métricas:', err);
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

  const pairedRows = useMemo(
    () => filteredRows.filter(r => r.is_paired_complete && r.block_A && r.block_B),
    [filteredRows]
  );

  const summaryCounts = useMemo(() => {
    const total = rows.length;
    const pairedAll = rows.filter(r => r.is_paired_complete).length;
    const legitPaired = rows.filter(r => r.is_paired_complete && r.es_legitimo).length;
    const seqSinCon = pairedRows.filter(r => r.secuencia === 'sin_mapa->con_mapa').length;
    const seqConSin = pairedRows.filter(r => r.secuencia === 'con_mapa->sin_mapa').length;
    return { total, pairedAll, legitPaired, seqSinCon, seqConSin };
  }, [rows, pairedRows]);

  const blockMetrics = useMemo(() => {
    return [
      {
        label: 'Exactitud Global',
        desc: 'Decisión correcta en los 30 ítems',
        unit: '%',
        stats: summarizePair(
          pairedRows.map(r => r.block_A!.metrics.exactitud_global),
          pairedRows.map(r => r.block_B!.metrics.exactitud_global)
        )
      },
      {
        label: 'Exactitud en Atajos (cr_mw)',
        desc: 'Rechazo correcto en atajos espurios',
        unit: '%',
        stats: summarizePair(
          pairedRows.map(r => r.block_A!.metrics.exactitud_atajos),
          pairedRows.map(r => r.block_B!.metrics.exactitud_atajos)
        )
      },
      {
        label: 'Sensibilidad (cr_mr)',
        desc: 'Aceptación correcta en salidas válidas',
        unit: '%',
        stats: summarizePair(
          pairedRows.map(r => r.block_A!.metrics.sensibilidad),
          pairedRows.map(r => r.block_B!.metrics.sensibilidad)
        )
      },
      {
        label: 'Especificidad (cr_mw, cw_mr, cw_mw)',
        desc: 'Rechazo correcto en estratos no aceptables',
        unit: '%',
        stats: summarizePair(
          pairedRows.map(r => r.block_A!.metrics.especificidad),
          pairedRows.map(r => r.block_B!.metrics.especificidad)
        )
      },
      {
        label: 'Exactitud Solo Clase',
        desc: 'Aceptar cr_* y rechazar cw_*',
        unit: '%',
        stats: summarizePair(
          pairedRows.map(r => r.block_A!.metrics.exactitud_solo_clase),
          pairedRows.map(r => r.block_B!.metrics.exactitud_solo_clase)
        )
      },
      {
        label: 'Mediana de Latencia por Ítem',
        desc: 'Tiempo de respuesta por ítem',
        unit: ' ms',
        stats: summarizePair(
          pairedRows.map(r => r.block_A!.metrics.mediana_latencia_ms),
          pairedRows.map(r => r.block_B!.metrics.mediana_latencia_ms)
        )
      },
      {
        label: 'Tiempo Total de Bloque',
        desc: 'Duración total del bloque de 30 ítems',
        unit: ' ms',
        stats: summarizePair(
          pairedRows.map(r => r.block_A!.total_time_ms),
          pairedRows.map(r => r.block_B!.total_time_ms)
        )
      }
    ];
  }, [pairedRows]);

  const stratumMetrics = useMemo(() => {
    return STRATA.map(estrato => ({
      estrato,
      acc: summarizePair(
        pairedRows.map(r => r.block_A!.metrics.por_estrato[estrato].tasa_acierto),
        pairedRows.map(r => r.block_B!.metrics.por_estrato[estrato].tasa_acierto)
      ),
      medLat: summarizePair(
        pairedRows.map(r => r.block_A!.metrics.por_estrato[estrato].mediana_latencia_ms),
        pairedRows.map(r => r.block_B!.metrics.por_estrato[estrato].mediana_latencia_ms)
      ),
      avgLat: summarizePair(
        pairedRows.map(r => r.block_A!.metrics.por_estrato[estrato].promedio_latencia_ms),
        pairedRows.map(r => r.block_B!.metrics.por_estrato[estrato].promedio_latencia_ms)
      )
    }));
  }, [pairedRows]);

  const tlxMetrics = useMemo(() => {
    const tlxRows = pairedRows.filter(r => r.block_A?.tlx && r.block_B?.tlx);
    const extract = (fn: (r: WideExperimentRow) => [number, number]) => {
      const aVals: number[] = [];
      const bVals: number[] = [];
      for (const r of tlxRows) {
        const [a, b] = fn(r);
        aVals.push(a);
        bVals.push(b);
      }
      return summarizePair(aVals, bVals);
    };

    return [
      { label: 'Raw NASA-TLX Global', stats: extract(r => [r.block_A!.tlx!.raw_tlx_score, r.block_B!.tlx!.raw_tlx_score]) },
      { label: 'Demanda Mental', stats: extract(r => [r.block_A!.tlx!.demanda_mental, r.block_B!.tlx!.demanda_mental]) },
      { label: 'Demanda Física', stats: extract(r => [r.block_A!.tlx!.demanda_fisica, r.block_B!.tlx!.demanda_fisica]) },
      { label: 'Demanda Temporal', stats: extract(r => [r.block_A!.tlx!.demanda_temporal, r.block_B!.tlx!.demanda_temporal]) },
      { label: 'Rendimiento Invertido (100 - R)', stats: extract(r => [r.block_A!.tlx!.rendimiento_invertido, r.block_B!.tlx!.rendimiento_invertido]) },
      { label: 'Esfuerzo', stats: extract(r => [r.block_A!.tlx!.esfuerzo, r.block_B!.tlx!.esfuerzo]) },
      { label: 'Nivel de Frustración', stats: extract(r => [r.block_A!.tlx!.nivel_frustracion, r.block_B!.tlx!.nivel_frustracion]) }
    ];
  }, [pairedRows]);

  const handleExportCsv = () => {
    const csv = exportWideRowsToCsv(filteredRows);
    const dateStr = new Date().toISOString().slice(0, 10);
    downloadFile(csv, `experimento_mapa_atencion_ancho_${dateStr}.csv`, 'text/csv;charset=utf-8;');
  };

  const handleExportJson = () => {
    const payload = {
      exported_at: new Date().toISOString(),
      filters: { onlyPaired, onlyLegitimate, sequenceFilter },
      summary: summaryCounts,
      block_metrics: blockMetrics,
      stratum_metrics: stratumMetrics,
      tlx_metrics: tlxMetrics,
      participants_wide: filteredRows
    };
    const dateStr = new Date().toISOString().slice(0, 10);
    downloadFile(JSON.stringify(payload, null, 2), `experimento_mapa_atencion_metricas_${dateStr}.json`, 'application/json;charset=utf-8;');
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
            Métricas del Experimento (Stanford Dogs · Mapa de Atención)
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Resumen descriptivo intra-sujeto (Con mapa de atención vs. Sin mapa) · 4 estratos · Raw NASA-TLX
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
          Muestra filtrada: <strong>{filteredRows.length}</strong> de {summaryCounts.total} registros ({summaryCounts.seqSinCon} Sin→Con · {summaryCounts.seqConSin} Con→Sin)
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
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Δ Exactitud Global (Con − Sin)</div>
          <div className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-1">
            {pairedRows.length > 0 ? formatSigned2(blockMetrics[0].stats.delta.mean, '%') : '—'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Mediana Δ: {pairedRows.length > 0 ? formatSigned2(blockMetrics[0].stats.delta.median, '%') : '—'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Δ Atajos cr_mw (Con − Sin)</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {pairedRows.length > 0 ? formatSigned2(blockMetrics[1].stats.delta.mean, '%') : '—'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Mediana Δ: {pairedRows.length > 0 ? formatSigned2(blockMetrics[1].stats.delta.median, '%') : '—'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Δ Mediana Latencia / Δ TLX (Con − Sin)</div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-1">
            {pairedRows.length > 0 ? formatSigned2(blockMetrics[5].stats.delta.mean, ' ms') : '—'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Δ Raw TLX: {tlxMetrics[0].stats.n > 0 ? formatSigned2(tlxMetrics[0].stats.delta.mean) : '—'}
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('metrics')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            activeTab === 'metrics'
              ? 'bg-blue-600 text-white'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <Layers className="w-4 h-4" />
          Métricas por Bloque, Estrato y TLX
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
          Cargando métricas experimentales...
        </div>
      ) : activeTab === 'metrics' ? (
        <div className="space-y-6">
          {/* Block Metrics */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Métricas de Bloque (Con mapa de atención vs. Sin mapa)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 uppercase">
                  <tr>
                    <th className="px-4 py-3">Métrica</th>
                    <th className="px-4 py-3">N</th>
                    <th className="px-4 py-3">Sin mapa (Media±DE / Med)</th>
                    <th className="px-4 py-3">Con mapa (Media±DE / Med)</th>
                    <th className="px-4 py-3">Δ (Con − Sin)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {blockMetrics.map(m => (
                    <tr key={m.label} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900 dark:text-white">{m.label}</div>
                        <div className="text-[11px] text-slate-400">{m.desc}</div>
                      </td>
                      <td className="px-4 py-3 font-mono">{m.stats.n}</td>
                      <td className="px-4 py-3 font-mono">
                        {m.stats.n > 0 ? `${formatFixed2(m.stats.sinMapa.mean)}±${formatFixed2(m.stats.sinMapa.sd)}${m.unit} / ${formatFixed2(m.stats.sinMapa.median)}${m.unit}` : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono">
                        {m.stats.n > 0 ? `${formatFixed2(m.stats.conMapa.mean)}±${formatFixed2(m.stats.conMapa.sd)}${m.unit} / ${formatFixed2(m.stats.conMapa.median)}${m.unit}` : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-blue-600 dark:text-blue-400">
                        {m.stats.n > 0 ? `${formatSigned2(m.stats.delta.mean, m.unit)} (Med: ${formatSigned2(m.stats.delta.median, m.unit)})` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 4 Strata Breakdown */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Métricas por Estrato (cr_mr, cr_mw, cw_mr, cw_mw)
              </h3>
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
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {stratumMetrics.map(({ estrato, acc, medLat, avgLat }) => (
                    <tr key={estrato} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-slate-900 dark:text-white">{STRATUM_LABELS[estrato].title}</div>
                        <div className="text-[11px] text-slate-400">{STRATUM_LABELS[estrato].desc}</div>
                      </td>
                      <td className="px-4 py-3 font-mono">{acc.n > 0 ? formatFixed2(acc.sinMapa.mean, '%') : '—'}</td>
                      <td className="px-4 py-3 font-mono">{acc.n > 0 ? formatFixed2(acc.conMapa.mean, '%') : '—'}</td>
                      <td className="px-4 py-3 font-mono font-bold text-blue-600 dark:text-blue-400">
                        {acc.n > 0 ? formatSigned2(acc.delta.mean, '%') : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono">
                        {medLat.n > 0
                          ? `${formatFixed2(medLat.sinMapa.mean)} / ${formatFixed2(medLat.conMapa.mean)} ms (${formatSigned2(medLat.delta.mean)})`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono">
                        {avgLat.n > 0
                          ? `${formatFixed2(avgLat.sinMapa.mean)} / ${formatFixed2(avgLat.conMapa.mean)} ms (${formatSigned2(avgLat.delta.mean)})`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Raw NASA-TLX */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Carga Cognitiva Raw NASA-TLX (Con mapa − Sin mapa)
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
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {tlxMetrics.map(item => (
                    <tr key={item.label}>
                      <td className="px-4 py-2.5 font-medium text-slate-800 dark:text-slate-200">{item.label}</td>
                      <td className="px-4 py-2.5 font-mono">{item.stats.n > 0 ? formatFixed2(item.stats.sinMapa.mean) : '—'}</td>
                      <td className="px-4 py-2.5 font-mono">{item.stats.n > 0 ? formatFixed2(item.stats.conMapa.mean) : '—'}</td>
                      <td className="px-4 py-2.5 font-mono font-bold text-blue-600 dark:text-blue-400">
                        {item.stats.n > 0 ? formatSigned2(item.stats.delta.mean) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
                  <th className="px-3 py-3">Sin mapa: Exac / Sens / Esp / Med / TLX</th>
                  <th className="px-3 py-3">Con mapa: Exac / Sens / Esp / Med / TLX</th>
                  <th className="px-3 py-3">ΔExac</th>
                  <th className="px-3 py-3">Δcr_mw</th>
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
                      <td className="px-3 py-2.5 font-mono font-semibold" title={r.secuencia}>
                        {r.secuencia_exacta}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          r.es_legitimo
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                        }`}>
                          {r.es_legitimo ? 'Legítimo' : 'Ilegítimo'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 max-w-[160px] truncate" title={`${r.academic_level} · ${r.ai_experience}`}>
                        {r.academic_level}
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        {r.block_A
                          ? `${formatFixed2(r.block_A.metrics.exactitud_global)}% / ${formatFixed2(r.block_A.metrics.sensibilidad)}% / ${formatFixed2(r.block_A.metrics.especificidad)}% / ${formatFixed2(r.block_A.metrics.mediana_latencia_ms)}ms / ${formatFixed2(r.block_A.tlx?.raw_tlx_score)}`
                          : '—'}
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        {r.block_B
                          ? `${formatFixed2(r.block_B.metrics.exactitud_global)}% / ${formatFixed2(r.block_B.metrics.sensibilidad)}% / ${formatFixed2(r.block_B.metrics.especificidad)}% / ${formatFixed2(r.block_B.metrics.mediana_latencia_ms)}ms / ${formatFixed2(r.block_B.tlx?.raw_tlx_score)}`
                          : '—'}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold text-blue-600 dark:text-blue-400">
                        {formatSigned2(r.deltas.delta_exactitud_global, '%')}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {formatSigned2(r.deltas.delta_exactitud_atajos, '%')}
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        {formatSigned2(r.deltas.delta_mediana_latencia_ms, 'ms')}
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        {formatSigned2(r.deltas.delta_total_time_ms, 'ms')}
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        {formatSigned2(r.deltas.delta_raw_tlx_score)}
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
