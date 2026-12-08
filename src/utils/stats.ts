import { calculateMean, calculateMedian } from './metrics';

export interface DescriptiveStats {
  n: number;
  mean: number;
  sd: number;
  median: number;
  q1: number;
  q3: number;
  iqr: number;
  min: number;
  max: number;
}

export interface PairedTestResult {
  n: number;
  zeroVariance: boolean;
  statsA: DescriptiveStats;
  statsB: DescriptiveStats;
  statsDelta: DescriptiveStats;
  tStat: number | null;
  df: number | null;
  pValueT_twoSided: number | null;
  pValueT_oneSidedGreater: number | null; // H: Con mapa > Sin mapa (delta > 0)
  pValueT_oneSidedLess: number | null;    // H: Con mapa < Sin mapa (delta < 0)
  wilcoxonW: number | null;
  wilcoxonZ: number | null;
  wilcoxonMethod: 'exact' | 'normal' | 'degenerate' | null;
  pValueWilcoxon_twoSided: number | null;
  pValueWilcoxon_oneSidedGreater: number | null;
  pValueWilcoxon_oneSidedLess: number | null;
}

export interface HolmHypothesisResult {
  id: 'H1' | 'H2' | 'H3' | 'H4';
  label: string;
  metricKey: string;
  direction: 'greater' | 'less' | 'two-sided';
  test: PairedTestResult;
  rawPValueT: number | null;
  holmPValueT: number | null;
  significantT: boolean;
  rawPValueWilcoxon: number | null;
  holmPValueWilcoxon: number | null;
  significantWilcoxon: boolean;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return Number((sorted[base] + rest * (sorted[base + 1] - sorted[base])).toFixed(2));
  }
  return sorted[base];
}

export function computeDescriptiveStats(values: number[]): DescriptiveStats {
  if (!values || values.length === 0) {
    return { n: 0, mean: 0, sd: 0, median: 0, q1: 0, q3: 0, iqr: 0, min: 0, max: 0 };
  }
  const n = values.length;
  const sorted = [...values].sort((a, b) => a - b);
  const mean = calculateMean(values);
  const median = calculateMedian(values);
  const variance = n > 1
    ? values.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (n - 1)
    : 0;
  const sd = Number(Math.sqrt(variance).toFixed(2));
  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  const iqr = Number((q3 - q1).toFixed(2));

  return {
    n,
    mean: Number(mean.toFixed(2)),
    sd,
    median: Number(median.toFixed(2)),
    q1,
    q3,
    iqr,
    min: Number(sorted[0].toFixed(2)),
    max: Number(sorted[n - 1].toFixed(2))
  };
}

// Normal CDF approximation (Abramowitz & Stegun)
function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp((-z * z) / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - p : p;
}

// Log-gamma via Lanczos approximation
function logGamma(z: number): number {
  const g = 7;
  const p = [
    0.99999999999980993,
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  z -= 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i++) {
    x += p[i] / (z + i);
  }
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

// Continued fraction for regularized incomplete beta function I_x(a, b)
function betacf(a: number, b: number, x: number): number {
  const MAXIT = 200;
  const EPS = 3e-7;
  const FPMIN = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

function regularizedBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

function studentTCdf(t: number, df: number): number {
  const x = df / (df + t * t);
  const prob = 0.5 * regularizedBeta(x, df / 2, 0.5);
  return t >= 0 ? 1 - prob : prob;
}

/**
 * Ejecuta prueba t pareada y prueba de rangos con signo de Wilcoxon (Con mapa - Sin mapa).
 * Para muestras pequeñas (m <= 15 diferencias no nulas), calcula el p-valor exacto de Wilcoxon
 * enumerando las 2^m combinaciones de signos; para m > 15 usa aproximación normal con corrección de empates.
 */
export function runPairedTests(
  valuesA: number[],
  valuesB: number[]
): PairedTestResult {
  const n = Math.min(valuesA.length, valuesB.length);
  const aSlice = valuesA.slice(0, n);
  const bSlice = valuesB.slice(0, n);
  const deltas = aSlice.map((a, i) => Number((bSlice[i] - a).toFixed(4)));

  const statsA = computeDescriptiveStats(aSlice);
  const statsB = computeDescriptiveStats(bSlice);
  const statsDelta = computeDescriptiveStats(deltas);

  if (n < 2) {
    return {
      n,
      zeroVariance: false,
      statsA,
      statsB,
      statsDelta,
      tStat: null,
      df: null,
      pValueT_twoSided: null,
      pValueT_oneSidedGreater: null,
      pValueT_oneSidedLess: null,
      wilcoxonW: null,
      wilcoxonZ: null,
      wilcoxonMethod: null,
      pValueWilcoxon_twoSided: null,
      pValueWilcoxon_oneSidedGreater: null,
      pValueWilcoxon_oneSidedLess: null
    };
  }

  // Paired t-test
  const meanD = deltas.reduce((s, d) => s + d, 0) / n;
  const varD = deltas.reduce((s, d) => s + Math.pow(d - meanD, 2), 0) / (n - 1);
  const seD = Math.sqrt(varD / n);
  const df = n - 1;
  const zeroVariance = seD === 0;

  let tStat: number | null = null;
  let pValueT_twoSided: number | null = null;
  let pValueT_oneSidedGreater: number | null = null;
  let pValueT_oneSidedLess: number | null = null;

  if (seD > 0) {
    tStat = Number((meanD / seD).toFixed(4));
    const cdf = studentTCdf(tStat, df);
    pValueT_oneSidedGreater = Number((1 - cdf).toFixed(4));
    pValueT_oneSidedLess = Number(cdf.toFixed(4));
    pValueT_twoSided = Number((2 * Math.min(cdf, 1 - cdf)).toFixed(4));
  } else if (meanD === 0) {
    tStat = 0;
    pValueT_twoSided = 1;
    pValueT_oneSidedGreater = 0.5;
    pValueT_oneSidedLess = 0.5;
  } else {
    // Varianza nula con diferencia constante no cero entre sujetos
    tStat = null;
    pValueT_twoSided = 0;
    pValueT_oneSidedGreater = meanD > 0 ? 0 : 1;
    pValueT_oneSidedLess = meanD < 0 ? 0 : 1;
  }

  // Wilcoxon signed-rank test (excluding zero differences, with tie-averaged ranks)
  const nonZero = deltas
    .map(d => ({ d, abs: Math.abs(d) }))
    .filter(item => item.abs > 0)
    .sort((x, y) => x.abs - y.abs);

  const m = nonZero.length;
  let wilcoxonW: number | null = null;
  let wilcoxonZ: number | null = null;
  let wilcoxonMethod: 'exact' | 'normal' | 'degenerate' | null = null;
  let pValueWilcoxon_twoSided: number | null = null;
  let pValueWilcoxon_oneSidedGreater: number | null = null;
  let pValueWilcoxon_oneSidedLess: number | null = null;

  if (m === 0) {
    wilcoxonW = 0;
    wilcoxonZ = 0;
    wilcoxonMethod = 'degenerate';
    pValueWilcoxon_twoSided = 1;
    pValueWilcoxon_oneSidedGreater = 0.5;
    pValueWilcoxon_oneSidedLess = 0.5;
  } else {
    const ranks = new Array<number>(m);
    let tieCorrectionSum = 0;
    let i = 0;
    while (i < m) {
      let j = i;
      while (j + 1 < m && nonZero[j + 1].abs === nonZero[i].abs) {
        j++;
      }
      const avgRank = (i + 1 + (j + 1)) / 2;
      for (let k = i; k <= j; k++) {
        ranks[k] = avgRank;
      }
      const tCount = j - i + 1;
      if (tCount > 1) {
        tieCorrectionSum += tCount * tCount * tCount - tCount;
      }
      i = j + 1;
    }

    let wPlus = 0;
    for (let idx = 0; idx < m; idx++) {
      if (nonZero[idx].d > 0) {
        wPlus += ranks[idx];
      }
    }
    wilcoxonW = Number(wPlus.toFixed(2));
    const totalRankSum = (m * (m + 1)) / 2;
    const expectedW = totalRankSum / 2;
    const varW = (m * (m + 1) * (2 * m + 1) - tieCorrectionSum / 2) / 24;
    if (varW > 0) {
      wilcoxonZ = Number(((wPlus - expectedW) / Math.sqrt(varW)).toFixed(4));
    }

    if (m <= 15) {
      // Cálculo exacto por enumeración de las 2^m combinaciones de signos
      wilcoxonMethod = 'exact';
      const totalCombos = 1 << m;
      let countGE = 0;
      let countLE = 0;
      const eps = 1e-9;
      for (let mask = 0; mask < totalCombos; mask++) {
        let sum = 0;
        for (let bit = 0; bit < m; bit++) {
          if (mask & (1 << bit)) {
            sum += ranks[bit];
          }
        }
        if (sum >= wPlus - eps) countGE++;
        if (sum <= wPlus + eps) countLE++;
      }
      pValueWilcoxon_oneSidedGreater = Number((countGE / totalCombos).toFixed(4));
      pValueWilcoxon_oneSidedLess = Number((countLE / totalCombos).toFixed(4));
      pValueWilcoxon_twoSided = Number(
        Math.min(1, 2 * Math.min(countGE / totalCombos, countLE / totalCombos)).toFixed(4)
      );
    } else if (varW > 0 && wilcoxonZ !== null) {
      wilcoxonMethod = 'normal';
      const cdfZ = normalCdf(wilcoxonZ);
      pValueWilcoxon_oneSidedGreater = Number((1 - cdfZ).toFixed(4));
      pValueWilcoxon_oneSidedLess = Number(cdfZ.toFixed(4));
      pValueWilcoxon_twoSided = Number((2 * Math.min(cdfZ, 1 - cdfZ)).toFixed(4));
    }
  }

  return {
    n,
    zeroVariance,
    statsA,
    statsB,
    statsDelta,
    tStat,
    df,
    pValueT_twoSided,
    pValueT_oneSidedGreater,
    pValueT_oneSidedLess,
    wilcoxonW,
    wilcoxonZ,
    wilcoxonMethod,
    pValueWilcoxon_twoSided,
    pValueWilcoxon_oneSidedGreater,
    pValueWilcoxon_oneSidedLess
  };
}

/**
 * Aplica corrección de Holm-Bonferroni (step-down) para k hipótesis (α = 0.05).
 */
export function applyHolmBonferroni(
  pValues: Array<number | null>
): Array<number | null> {
  const valid = pValues
    .map((p, idx) => ({ p, idx }))
    .filter((item): item is { p: number; idx: number } => item.p !== null && !Number.isNaN(item.p));

  const adjusted = new Array<number | null>(pValues.length).fill(null);
  if (valid.length === 0) return adjusted;

  const sorted = [...valid].sort((a, b) => a.p - b.p);
  const k = sorted.length;
  let prevMax = 0;

  for (let i = 0; i < k; i++) {
    const mult = k - i;
    const rawAdj = Math.min(1, sorted[i].p * mult);
    const stepAdj = Math.max(prevMax, rawAdj);
    prevMax = stepAdj;
    adjusted[sorted[i].idx] = Number(stepAdj.toFixed(4));
  }

  return adjusted;
}
