#!/usr/bin/env python3
"""
Análisis estadístico y figuras del experimento:
"Impacto de los mapas de atención en la validación humana de clasificadores".

Uso:
    python3 analisis_experimento.py resultados.csv --items item_responses.csv --salida salida

Entradas:
    resultados.csv  exportación "ancha" de la plataforma (una fila por sesión).
    --items         (opcional) respuestas por ítem. Habilita el modelo logístico
                    mixto de H2 (efectos aleatorios por sujeto e ítem), la revisión
                    de latencias por ítem y las figuras por ítem.
    El modelo mixto se ajusta con R/lme4 (modelo_mixto_h2.R, en la misma carpeta).
    Si R no está disponible, H2 usa una logística GEE por sujeto como respaldo.
Salida (en --salida, por defecto ./salida):
    - figuras/*.png              -> figuras del informe y complementarias
    - resultados.txt             -> resumen legible de todos los números
    - modelo_mixto.txt           -> salida del modelo mixto (si R está disponible)
    - datos_por_participante.csv -> métricas por participante válido (base de H1, H3, H4)
    - respuestas_por_item.csv    -> respuestas válidas con condición e ítem (base de H2)

Requisitos: pandas, numpy, scipy, matplotlib, statsmodels
    pip install pandas numpy scipy matplotlib statsmodels

Convenciones:
    A = Control (sin mapa), B = Tratamiento (con mapa).
    Diferencias siempre como B - A (positivo = B mayor).
    Pruebas unilaterales en la dirección de H1 de cada hipótesis.
"""

import sys
import os
import argparse
import shutil
import subprocess
import warnings

import numpy as np
import pandas as pd
from scipy import stats
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt

warnings.filterwarnings("ignore", category=FutureWarning)

ALPHA = 0.05

# ---------------------------------------------------------------------------
# Estilo de las figuras
# ---------------------------------------------------------------------------
COL_A = "#257de0"   # Control A (sin mapa)  - azul
COL_B = "#f47230"   # Tratamiento B (con mapa) - naranjo
COL_PAR = "#b3b3b3" # líneas que unen pares
TXT = "#191919"
TXT2 = "#666666"
GRID = "#e6e6e6"

plt.rcParams.update({
    "font.family": "DejaVu Sans",
    "font.size": 10,
    "axes.edgecolor": TXT2,
    "axes.labelcolor": TXT,
    "axes.titlesize": 11,
    "axes.titleweight": "bold",
    "axes.spines.top": False,
    "axes.spines.right": False,
    "axes.grid": True,
    "axes.grid.axis": "y",
    "grid.color": GRID,
    "grid.linewidth": 0.8,
    "xtick.color": TXT2,
    "ytick.color": TXT2,
    "legend.frameon": False,
    "savefig.dpi": 200,
    "savefig.bbox": "tight",
})

ESTRATOS = [
    ("cr_mr", r"C✓M✓", "aceptar"),
    ("cr_mw", r"C✓M✗", "acierto espurio"),
    ("cw_mr", r"C✗M✓", "rechazar"),
    ("cw_mw", r"C✗M✗", "rechazar"),
]

TLX_SUB = [
    ("demanda_mental", "Demanda\nmental"),
    ("demanda_fisica", "Demanda\nfísica"),
    ("demanda_temporal", "Demanda\ntemporal"),
    ("rendimiento_invertido", "Rendimiento\n(invertido)"),
    ("esfuerzo", "Esfuerzo"),
    ("nivel_frustracion", "Frustración"),
]


# ---------------------------------------------------------------------------
# Utilidades estadísticas
# ---------------------------------------------------------------------------
def describe(x):
    x = pd.Series(x).dropna()
    q1, q3 = np.percentile(x, [25, 75])
    return dict(n=len(x), media=x.mean(), de=x.std(ddof=1), mediana=x.median(),
                q1=q1, q3=q3, ric=q3 - q1, min=x.min(), max=x.max())


def holm(pvals):
    """Ajuste secuencial de Holm. Devuelve p ajustados en el orden original."""
    p = np.asarray(pvals, dtype=float)
    k = len(p)
    orden = np.argsort(p)
    adj = np.empty(k)
    acumulado = 0.0
    for i, idx in enumerate(orden):
        val = min(1.0, (k - i) * p[idx])
        acumulado = max(acumulado, val)
        adj[idx] = acumulado
    return adj


def prueba_pareada(a, b, nombre):
    """
    Contraste unilateral B > A sobre diferencias pareadas.
    Shapiro-Wilk sobre d = B - A decide entre t pareada y Wilcoxon.
    Se calculan ambas; 'principal' indica cuál corresponde según el plan.
    """
    d = np.asarray(b) - np.asarray(a)
    n = len(d)
    sw_w, sw_p = stats.shapiro(d)
    normal = sw_p > ALPHA

    # t pareada unilateral
    t_res = stats.ttest_rel(b, a, alternative="greater")
    dz = d.mean() / d.std(ddof=1) if d.std(ddof=1) > 0 else np.nan
    t_crit = stats.t.ppf(0.975, n - 1)
    ic = (d.mean() - t_crit * d.std(ddof=1) / np.sqrt(n),
          d.mean() + t_crit * d.std(ddof=1) / np.sqrt(n))

    # Wilcoxon unilateral (descarta ceros, método por defecto de scipy)
    w_res = stats.wilcoxon(b, a, alternative="greater", zero_method="wilcox")
    nz = d[d != 0]
    rangos = stats.rankdata(np.abs(nz))
    r_pos, r_neg = rangos[nz > 0].sum(), rangos[nz < 0].sum()
    r_rb = (r_pos - r_neg) / (r_pos + r_neg) if len(nz) else np.nan  # correlación biserial de rangos

    principal = "t pareada" if normal else "Wilcoxon"
    p_principal = t_res.pvalue if normal else w_res.pvalue
    efecto = dz if normal else r_rb
    efecto_nombre = "d_z de Cohen" if normal else "r biserial de rangos"

    return dict(hipotesis=nombre, n=n, dif_media=d.mean(), dif_mediana=np.median(d),
                ic95_inf=ic[0], ic95_sup=ic[1],
                shapiro_W=sw_w, shapiro_p=sw_p, normal=normal,
                t=t_res.statistic, gl=n - 1, p_t=t_res.pvalue, d_z=dz,
                W=w_res.statistic, p_wilcoxon=w_res.pvalue, n_no_cero=len(nz), r_rb=r_rb,
                prueba=principal, p=p_principal, efecto=efecto, efecto_nombre=efecto_nombre)


def gee_espurio(df):
    """
    Regresión logística con efecto de sujeto para el estrato C✓M✗ (H2).
    La exportación es agregada por sujeto (aciertos de 6 ítems por condición),
    por lo que se reconstruyen las respuestas binarias y se ajusta un GEE
    logístico con correlación intercambiable por sujeto (aproximación al modelo
    mixto planificado; el efecto aleatorio por ítem requiere datos por ítem).
    """
    try:
        import statsmodels.api as sm
        import statsmodels.formula.api as smf
    except ImportError:
        return None
    filas = []
    for _, r in df.iterrows():
        for cond, col in (("A", "A_cr_mw_correct_count"), ("B", "B_cr_mw_correct_count")):
            k = int(r[col])
            tot = int(r[col.replace("correct_count", "total_items")])
            filas += [dict(sujeto=r["experiment_id"], B=int(cond == "B"), acierto=1)] * k
            filas += [dict(sujeto=r["experiment_id"], B=int(cond == "B"), acierto=0)] * (tot - k)
    larga = pd.DataFrame(filas)
    mod = smf.gee("acierto ~ B", groups="sujeto", data=larga,
                  family=sm.families.Binomial(),
                  cov_struct=sm.cov_struct.Exchangeable())
    res = mod.fit()
    b = res.params["B"]
    se = res.bse["B"]
    z = b / se
    p_uni = 1 - stats.norm.cdf(z)  # unilateral: B > A
    ic = (np.exp(b - 1.96 * se), np.exp(b + 1.96 * se))
    return dict(beta=b, se=se, z=z, p_unilateral=p_uni, OR=np.exp(b),
                OR_ic_inf=ic[0], OR_ic_sup=ic[1], n_obs=len(larga))


# ---------------------------------------------------------------------------
# Carga y preparación
# ---------------------------------------------------------------------------
def cargar(ruta):
    raw = pd.read_csv(ruta)
    total = len(raw)
    ileg = raw[raw["es_legitimo"] != True]
    df = raw[(raw["es_legitimo"] == True) & (raw["is_paired_complete"] == True)].copy()

    # Renombrar prefijos a A/B
    ren = {}
    for c in df.columns:
        if c.startswith("sin_mapa_"):
            ren[c] = "A_" + c[len("sin_mapa_"):]
        elif c.startswith("con_mapa_"):
            ren[c] = "B_" + c[len("con_mapa_"):]
    df = df.rename(columns=ren)

    # Latencia en segundos
    for p in ("A", "B"):
        df[f"{p}_lat_s"] = df[f"{p}_mediana_latencia_ms"] / 1000
        df[f"{p}_tiempo_bloque_min"] = df[f"{p}_total_time_ms"] / 60000
        # Primer bloque: 1 si la condición se aplicó en el bloque 1
        df[f"{p}_posicion"] = df[f"{p}_block_number"]

    df["orden"] = np.where(df["A_block_number"] == 1, "A primero", "B primero")
    return raw, df, total, ileg


def cargar_items(ruta_items, raw):
    """Une las respuestas por ítem con la condición y el conjunto de cada bloque."""
    it = pd.read_csv(ruta_items)
    mapa = []
    for _, r in raw.iterrows():
        for pref, cond in (("sin_mapa", "A"), ("con_mapa", "B")):
            mapa.append(dict(experiment_id=r["experiment_id"], block_number=r[f"{pref}_block_number"],
                             condicion=cond, set=r[f"{pref}_set_id"], legitimo=r["es_legitimo"] == True))
    d = it.merge(pd.DataFrame(mapa), on=["experiment_id", "block_number"], how="left")
    if d["condicion"].isna().any():
        raise ValueError("Hay respuestas por ítem sin sesión correspondiente en el archivo ancho.")
    d["item"] = "S" + d["set"].astype(int).astype(str) + "_" + d["image_id"].astype(str)
    d["is_correct"] = d["is_correct"].astype(str).str.lower() == "true"
    return d


def modelo_mixto_r(ruta_items_largo, carpeta):
    """Ejecuta modelo_mixto_h2.R si Rscript está disponible. Devuelve dict o None."""
    script = os.path.join(os.path.dirname(os.path.abspath(__file__)), "modelo_mixto_h2.R")
    if not shutil.which("Rscript") or not os.path.exists(script):
        return None
    salida = os.path.join(carpeta, "modelo_mixto.txt")
    try:
        subprocess.run(["Rscript", script, ruta_items_largo, salida], check=True,
                       capture_output=True, text=True, timeout=600)
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as e:
        print("Aviso: el modelo mixto en R falló:", getattr(e, "stderr", e))
        return None
    res = {}
    for linea in open(salida):
        k, v = linea.strip().split("=", 1)
        res[k] = v if v in ("TRUE", "FALSE") else float(v)
    return res


# ---------------------------------------------------------------------------
# Figuras
# ---------------------------------------------------------------------------
def _guardar(fig, carpeta, nombre):
    fig.savefig(os.path.join(carpeta, f"{nombre}.png"))
    plt.close(fig)


def fig_pareada(df, col, titulo, ylabel, carpeta, nombre, ylim=None, fmt="{:.1f}"):
    """Box plot por condición + puntos individuales unidos por par (figura individual)."""
    fig, ax = plt.subplots(figsize=(4.2, 4.0))
    _dibujar_pareada(ax, df, col, titulo, ylabel, ylim, fmt)
    ax.text(0.0, -0.13, f"n = {len(df)} participantes; las líneas grises unen a cada persona.",
            transform=ax.transAxes, fontsize=7.5, color=TXT2)
    _guardar(fig, carpeta, nombre)


def fig_panel_principal(df, carpeta):
    """Panel de 3 gráficos pareados (exactitud, latencia, TLX) al ancho de una página LNCS."""
    fig, axes = plt.subplots(1, 3, figsize=(7.4, 3.0))
    _dibujar_pareada(axes[0], df, "exactitud_global", "(a) Exactitud global", "Decisiones correctas (%)",
                     (40, 100), "{:.1f}", etiqueta_corta=True)
    _dibujar_pareada(axes[1], df, "lat_s", "(b) Mediana de latencia", "Segundos",
                     None, "{:.2f}", etiqueta_corta=True)
    _dibujar_pareada(axes[2], df, "raw_tlx_score", "(c) Raw NASA-TLX", "Puntaje (0–100)",
                     (0, 70), "{:.1f}", etiqueta_corta=True)
    fig.tight_layout(w_pad=1.5)
    _guardar(fig, carpeta, "fig_panel_principal")


def _dibujar_pareada(ax, df, col, titulo, ylabel, ylim=None, fmt="{:.1f}", etiqueta_corta=False):
    a, b = df[f"A_{col}"].values, df[f"B_{col}"].values
    rng = np.random.default_rng(7)
    jit = rng.uniform(-0.06, 0.06, len(a))
    for ya, yb, j in zip(a, b, jit):
        ax.plot([1 + j, 2 + j], [ya, yb], color=COL_PAR, lw=0.8, zorder=1)
    bp = ax.boxplot([a, b], positions=[1, 2], widths=0.42, patch_artist=True,
                    showfliers=False, zorder=2,
                    medianprops=dict(color=TXT, lw=2),
                    whiskerprops=dict(color=TXT2, lw=1), capprops=dict(color=TXT2, lw=1),
                    boxprops=dict(lw=1, edgecolor=TXT2))
    for patch, c in zip(bp["boxes"], (COL_A, COL_B)):
        patch.set_facecolor(c)
        patch.set_alpha(0.28)
    ax.scatter(1 + jit, a, s=26, color=COL_A, edgecolor="white", lw=1.2, zorder=3)
    ax.scatter(2 + jit, b, s=26, color=COL_B, edgecolor="white", lw=1.2, zorder=3)
    for x, v, c in ((1, a, COL_A), (2, b, COL_B)):
        ax.annotate(("" if etiqueta_corta else "Mdn ") + fmt.format(np.median(v)).replace(".", ","),
                    (x + 0.25, np.median(v)), va="center", fontsize=8.5, color=TXT)
    ax.set_xticks([1, 2], ["A\nsin mapa", "B\ncon mapa"] if etiqueta_corta else ["A: sin mapa", "B: con mapa"])
    ax.set_xlim(0.5, 2.85)
    if ylim:
        ax.set_ylim(*ylim)
    ax.set_ylabel(ylabel)
    ax.set_title(titulo, loc="left")


def fig_estratos(df, carpeta):
    """Exactitud media (IC95%) por estrato y condición. Formato compacto (Fig. 2 del informe)."""
    fig, ax = plt.subplots(figsize=(5.0, 2.9))
    x = np.arange(len(ESTRATOS))
    w = 0.36
    for i, (p, c, lab) in enumerate((("A", COL_A, "A: sin mapa"), ("B", COL_B, "B: con mapa"))):
        medias, err = [], []
        for key, _, _ in ESTRATOS:
            v = df[f"{p}_{key}_tasa_acierto"]
            medias.append(v.mean())
            err.append(stats.t.ppf(0.975, len(v) - 1) * v.std(ddof=1) / np.sqrt(len(v)))
        pos = x + (i - 0.5) * (w + 0.02)
        ax.bar(pos, medias, width=w, color=c, label=lab, zorder=2)
        ax.errorbar(pos, medias, yerr=err, fmt="none", ecolor=TXT, elinewidth=1, capsize=3, zorder=3)
        for xx, m in zip(pos, medias):
            ax.text(xx, 2, f"{m:.0f}", ha="center", va="bottom", fontsize=8, color="white",
                    fontweight="bold", zorder=4)
    ax.set_xticks(x, [f"{s}\n({d})" for _, s, d in ESTRATOS], fontsize=8.5)
    ax.set_ylim(0, 105)
    ax.set_ylabel("Decisiones correctas (%)")
    ax.legend(loc="lower right", bbox_to_anchor=(1.0, 1.0), ncol=2, fontsize=8.5,
              borderaxespad=0.2, handlelength=1.2)
    _guardar(fig, carpeta, "fig2_exactitud_por_estrato")


def fig_tlx_subescalas(df, carpeta):
    fig, ax = plt.subplots(figsize=(6.6, 3.6))
    x = np.arange(len(TLX_SUB))
    w = 0.36
    for i, (p, c, lab) in enumerate((("A", COL_A, "A: sin mapa"), ("B", COL_B, "B: con mapa"))):
        medias = [df[f"{p}_{k}"].mean() for k, _ in TLX_SUB]
        err = [stats.t.ppf(0.975, len(df) - 1) * df[f"{p}_{k}"].std(ddof=1) / np.sqrt(len(df))
               for k, _ in TLX_SUB]
        pos = x + (i - 0.5) * (w + 0.02)
        ax.bar(pos, medias, width=w, color=c, label=lab, zorder=2)
        ax.errorbar(pos, medias, yerr=err, fmt="none", ecolor=TXT, elinewidth=1, capsize=3, zorder=3)
    ax.set_xticks(x, [l for _, l in TLX_SUB], fontsize=8.5)
    ax.set_ylim(0, 100)
    ax.set_ylabel("Puntaje (0–100, mayor = más carga)")
    ax.set_title("Subescalas Raw NASA-TLX", loc="left")
    ax.legend(loc="upper right", ncol=2)
    ax.text(0.0, -0.25, "Barras: media; líneas: IC 95%. Rendimiento invertido (100 − x).",
            transform=ax.transAxes, fontsize=7.5, color=TXT2)
    _guardar(fig, carpeta, "fig5_tlx_subescalas")


def fig_qq(df, pruebas_cols, carpeta):
    """Q-Q normales de las diferencias B - A (verificación de supuestos)."""
    fig, axes = plt.subplots(1, len(pruebas_cols), figsize=(2.6 * len(pruebas_cols), 2.8))
    for ax, (col, titulo) in zip(axes, pruebas_cols):
        d = df[f"B_{col}"] - df[f"A_{col}"]
        (osm, osr), (pend, inter, _) = stats.probplot(d, dist="norm")
        ax.plot(osm, pend * osm + inter, color=TXT2, lw=1)
        ax.scatter(osm, osr, s=18, color=COL_A, edgecolor="white", lw=0.8, zorder=3)
        sw = stats.shapiro(d)
        ax.set_title(titulo, loc="left", fontsize=9.5)
        ax.text(0.03, 0.95, f"Shapiro-Wilk\np = {sw.pvalue:.3f}".replace(".", ","), transform=ax.transAxes,
                va="top", fontsize=7.5, color=TXT)
        ax.set_xlabel("Cuantil teórico", fontsize=8)
        ax.grid(axis="both")
    axes[0].set_ylabel("Diferencia B − A")
    _guardar(fig, carpeta, "fig6_qq_diferencias")


def fig_orden(df, carpeta):
    """Exactitud global según posición del bloque (efecto de orden)."""
    fig, ax = plt.subplots(figsize=(4.4, 3.6))
    for p, c, lab in (("A", COL_A, "A: sin mapa"), ("B", COL_B, "B: con mapa")):
        ms, es = [], []
        for pos in (1, 2):
            v = df.loc[df[f"{p}_block_number"] == pos, f"{p}_exactitud_global"]
            ms.append(v.mean())
            es.append(stats.t.ppf(0.975, len(v) - 1) * v.std(ddof=1) / np.sqrt(len(v)))
        ax.errorbar([1, 2], ms, yerr=es, color=c, marker="o", ms=7, lw=2, capsize=3,
                    markeredgecolor="white", label=lab)
        ax.annotate(lab, (2.12, ms[1]), va="center", fontsize=8.5, color=TXT)
    ax.set_xticks([1, 2], ["Bloque 1", "Bloque 2"])
    ax.set_xlim(0.7, 2.75)
    ax.set_ylabel("Exactitud global (%)")
    ax.set_title("Efecto de orden", loc="left")
    ax.text(0.0, -0.17, "Media e IC 95%; n = 12 por punto.", transform=ax.transAxes,
            fontsize=7.5, color=TXT2)
    _guardar(fig, carpeta, "fig7_efecto_orden")


def fig_sens_espec(df, carpeta):
    """Sensibilidad vs especificidad por participante (tasa de aceptación correcta / rechazo correcto)."""
    fig, ax = plt.subplots(figsize=(4.4, 4.2))
    for p, c, lab in (("A", COL_A, "A: sin mapa"), ("B", COL_B, "B: con mapa")):
        ax.scatter(df[f"{p}_especificidad"], df[f"{p}_sensibilidad"], s=34, color=c,
                   edgecolor="white", lw=1.2, label=lab, zorder=3)
        ax.scatter(df[f"{p}_especificidad"].mean(), df[f"{p}_sensibilidad"].mean(), s=130,
                   marker="D", color=c, edgecolor=TXT, lw=1.2, zorder=4)
    ax.set_xlim(0, 102)
    ax.set_ylim(0, 102)
    ax.set_xlabel("Especificidad: rechaza lo rechazable (%)")
    ax.set_ylabel("Sensibilidad: acepta lo aceptable (%)")
    ax.set_title("Sensibilidad y especificidad", loc="left")
    ax.grid(axis="both")
    ax.legend(loc="lower left")
    ax.text(0.0, -0.17, "Puntos: participantes; rombos: media por condición.",
            transform=ax.transAxes, fontsize=7.5, color=TXT2)
    _guardar(fig, carpeta, "fig8_sensibilidad_especificidad")


def fig_items(items, carpeta):
    """Exactitud de cada uno de los 60 ítems con y sin mapa, agrupados por estrato."""
    acc = (items.groupby(["item", "estrato", "condicion"])["is_correct"].mean() * 100).unstack()
    fig, axes = plt.subplots(1, 4, figsize=(9.6, 4.6), sharey=False,
                             gridspec_kw=dict(width_ratios=[2, 1, 1, 1]))
    for ax, (key, simb, desc) in zip(axes, ESTRATOS):
        sub = acc.loc[acc.index.get_level_values("estrato") == key].copy()
        sub = sub.sort_values("B")
        y = np.arange(len(sub))
        for yy, (a, b) in zip(y, sub[["A", "B"]].values):
            ax.plot([a, b], [yy, yy], color=COL_PAR, lw=1.2, zorder=1)
        ax.scatter(sub["A"], y, s=22, color=COL_A, edgecolor="white", lw=0.8, zorder=3, label="A: sin mapa")
        ax.scatter(sub["B"], y, s=22, color=COL_B, edgecolor="white", lw=0.8, zorder=3, label="B: con mapa")
        ax.set_yticks(y, list(sub.index.get_level_values("item")), fontsize=6)
        ax.set_xlim(-5, 105)
        ax.set_xticks([0, 50, 100])
        ax.set_title(f"{simb}\n({desc})", loc="left", fontsize=9.5)
        ax.grid(axis="x")
        ax.grid(axis="y", visible=False)
    axes[0].set_ylabel("Ítem (conjunto_imagen)")
    fig.supxlabel("Decisiones correctas por ítem (%)", fontsize=9.5)
    h, l = axes[0].get_legend_handles_labels()
    fig.suptitle("Exactitud por ítem", x=0.01, ha="left", fontweight="bold", fontsize=11)
    fig.tight_layout(rect=(0, 0, 1, 0.95))
    fig.legend(h, l, loc="upper right", ncol=2, fontsize=8.5)
    _guardar(fig, carpeta, "fig9_exactitud_por_item")


def fig_latencias_item(items, carpeta):
    """Distribución de latencias por ítem (escala logarítmica) por condición."""
    fig, ax = plt.subplots(figsize=(6.4, 3.4))
    bins = np.logspace(np.log10(500), np.log10(items["latency_ms"].max() * 1.1), 40)
    for p, c, lab in (("A", COL_A, "A: sin mapa"), ("B", COL_B, "B: con mapa")):
        v = items.loc[items["condicion"] == p, "latency_ms"]
        ax.hist(v, bins=bins, histtype="step", color=c, lw=2,
                label=f"{lab} (Mdn {v.median() / 1000:.2f} s)".replace(".", ","), zorder=2)
    ax.set_xscale("log")
    ax.set_xticks([1000, 2000, 5000, 10000, 30000, 100000, 300000],
                  ["1", "2", "5", "10", "30", "100", "300"])
    ax.axvline(30000, color=TXT2, lw=1, ls="--", zorder=1)
    ax.text(32000, ax.get_ylim()[1] * 0.35, "30 s", fontsize=7.5, color=TXT2)
    ax.set_xlabel("Latencia por ítem (s, escala logarítmica)")
    ax.set_ylabel("Respuestas")
    ax.set_title("Distribución de latencias por ítem", loc="left")
    ax.legend(loc="upper right", fontsize=8)
    _guardar(fig, carpeta, "fig10_latencias_por_item")


# ---------------------------------------------------------------------------
# Principal
# ---------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser(description="Análisis del experimento de mapas de atención")
    ap.add_argument("resultados", help="CSV ancho (una fila por sesión)")
    ap.add_argument("--items", help="CSV de respuestas por ítem (opcional)")
    ap.add_argument("--salida", default="salida", help="carpeta de salida")
    args = ap.parse_args()
    ruta, salida = args.resultados, args.salida
    cf = os.path.join(salida, "figuras")
    os.makedirs(cf, exist_ok=True)

    raw, df, total, ileg = cargar(ruta)
    items = None
    if args.items:
        items_todos = cargar_items(args.items, raw)
        items = items_todos[items_todos["legitimo"]].copy()
        ruta_largo = os.path.join(salida, "respuestas_por_item.csv")
        items.to_csv(ruta_largo, index=False)
    out = []
    P = out.append

    P("=" * 72)
    P("ANÁLISIS DEL EXPERIMENTO — mapas de atención")
    P("=" * 72)
    P(f"Sesiones en el archivo: {total}; legítimas y completas: {len(df)}; excluidas: {len(ileg)}")
    for _, r in ileg.iterrows():
        P(f"  - excluida {r['experiment_id'][:8]} ({r['secuencia_exacta']}): {r['motivo_ilegitimo']}")
    if "created_at" in raw.columns:  # opcional: puede eliminarse al anonimizar
        fechas = pd.to_datetime(raw["created_at"], utc=True).dt.tz_convert("America/Santiago")
        P(f"Rango de fechas (hora de Chile): {fechas.min():%Y-%m-%d} a {fechas.max():%Y-%m-%d}")
    P("Participantes por secuencia: " + str(df["secuencia_exacta"].value_counts().sort_index().to_dict()))
    P("Perfil:")
    for c in ("academic_level", "ai_experience", "dog_breed_knowledge"):
        P(f"  {c}: {df[c].value_counts().to_dict()}")

    # ---------------- Atípicos ----------------
    P("\n--- Revisión de atípicos (regla de Tukey, 1,5·RIC) ---")
    for col, lab in (("exactitud_global", "Exactitud global"), ("lat_s", "Mediana latencia (s)"),
                     ("tiempo_bloque_min", "Tiempo de bloque (min)"), ("raw_tlx_score", "Raw TLX")):
        for p in ("A", "B"):
            v = df[f"{p}_{col}"]
            q1, q3 = v.quantile([.25, .75])
            lo, hi = q1 - 1.5 * (q3 - q1), q3 + 1.5 * (q3 - q1)
            at = df.loc[(v < lo) | (v > hi), ["experiment_id", f"{p}_{col}"]]
            if len(at):
                vals = ", ".join(f"{i[:8]}={x:.2f}" for i, x in at.values)
                P(f"  {lab} [{p}]: {len(at)} atípico(s) fuera de [{lo:.2f}, {hi:.2f}] -> {vals}")
            else:
                P(f"  {lab} [{p}]: sin atípicos")
    P("  (Los atípicos se informan, no se eliminan: el plan solo excluye sesiones ilegítimas.)")
    if items is not None:
        lat = items["latency_ms"]
        P(f"\nLatencias por ítem (n={len(items)} respuestas): mín={lat.min()} ms, "
          f"mediana={lat.median():.0f} ms, P95={lat.quantile(.95):.0f} ms, máx={lat.max()} ms")
        for umbral in (30000, 60000):
            sel = items[lat > umbral]
            P(f"  > {umbral // 1000} s: {len(sel)} respuestas en {sel['experiment_id'].nunique()} sesiones")
        top = items.nlargest(5, "latency_ms")
        for _, r in top.iterrows():
            P(f"    {r['experiment_id'][:8]} cond={r['condicion']} estrato={r['estrato']} "
              f"item={r['item']} latencia={r['latency_ms'] / 1000:.1f} s correcto={r['is_correct']}")
        # coherencia con el archivo agregado
        agg = items.groupby(["experiment_id", "condicion"])["is_correct"].mean().unstack() * 100
        dif = max((agg["A"] - df.set_index("experiment_id")["A_exactitud_global"]).abs().max(),
                  (agg["B"] - df.set_index("experiment_id")["B_exactitud_global"]).abs().max())
        P(f"  Coherencia ítems vs. agregado: diferencia máxima de exactitud = {dif:.3f} pp")

    # ---------------- Descriptiva ----------------
    P("\n--- Estadística descriptiva por condición ---")
    variables = [
        ("exactitud_global", "Exactitud global (%)"),
        ("sensibilidad", "Sensibilidad (%)"),
        ("especificidad", "Especificidad (%)"),
        ("cr_mr_tasa_acierto", "Exactitud C✓M✓ (%)"),
        ("cr_mw_tasa_acierto", "Exactitud C✓M✗ espurio (%)"),
        ("cw_mr_tasa_acierto", "Exactitud C✗M✓ (%)"),
        ("cw_mw_tasa_acierto", "Exactitud C✗M✗ (%)"),
        ("exactitud_solo_clase", "Exactitud solo clase (%)"),
        ("lat_s", "Mediana latencia T (s)"),
        ("tiempo_bloque_min", "Tiempo de bloque (min)"),
        ("raw_tlx_score", "Raw NASA-TLX"),
        ("rendimiento", "Rendimiento percibido (confianza declarada)"),
    ] + [(k, "TLX " + l.replace("\n", " ")) for k, l in TLX_SUB]
    for col, lab in variables:
        a, b = describe(df[f"A_{col}"]), describe(df[f"B_{col}"])
        P(f"{lab}")
        for p, s in (("A", a), ("B", b)):
            P(f"   {p}: media={s['media']:.2f} DE={s['de']:.2f} mediana={s['mediana']:.2f} "
              f"RIC=[{s['q1']:.2f}; {s['q3']:.2f}] min={s['min']:.2f} max={s['max']:.2f}")
        d = df[f"B_{col}"] - df[f"A_{col}"]
        P(f"   B-A: media={d.mean():.2f} DE={d.std(ddof=1):.2f} mediana={d.median():.2f}; "
          f"B>A en {int((d > 0).sum())}, B=A en {int((d == 0).sum())}, B<A en {int((d < 0).sum())}")

    # ---------------- Pruebas de hipótesis ----------------
    P("\n--- Pruebas de hipótesis (unilaterales, B > A; Holm k = 4) ---")
    h1 = prueba_pareada(df["A_exactitud_global"], df["B_exactitud_global"], "H1")
    h2w = prueba_pareada(df["A_cr_mw_tasa_acierto"], df["B_cr_mw_tasa_acierto"], "H2")
    h3 = prueba_pareada(df["A_lat_s"], df["B_lat_s"], "H3")
    h4 = prueba_pareada(df["A_raw_tlx_score"], df["B_raw_tlx_score"], "H4")
    g = gee_espurio(df)
    mm = modelo_mixto_r(os.path.join(salida, "respuestas_por_item.csv"), salida) if items is not None else None

    # p de H2 para Holm: modelo mixto (plan); si no hay R, GEE por sujeto; si no, Wilcoxon
    if mm:
        p_h2, h2_tipo = mm["h2_p_unilateral"], "mixto"
    elif g:
        p_h2, h2_tipo = g["p_unilateral"], "gee"
    else:
        p_h2, h2_tipo = h2w["p"], "wilcoxon"
    pvals = [h1["p"], p_h2, h3["p"], h4["p"]]
    padj = holm(pvals)

    for r, pa in zip((h1, h2w, h3, h4), padj):
        P(f"\n{r['hipotesis']}: n={r['n']}, diferencia B-A media={r['dif_media']:.3f} "
          f"(IC95% [{r['ic95_inf']:.3f}; {r['ic95_sup']:.3f}]), mediana={r['dif_mediana']:.3f}")
        P(f"   Shapiro-Wilk sobre B-A: W={r['shapiro_W']:.3f}, p={r['shapiro_p']:.4f} -> "
          f"{'normal' if r['normal'] else 'NO normal'}")
        P(f"   t pareada: t({r['gl']})={r['t']:.3f}, p={r['p_t']:.5f}, d_z={r['d_z']:.3f}")
        P(f"   Wilcoxon: W+={r['W']:.1f}, p={r['p_wilcoxon']:.5f}, n≠0={r['n_no_cero']}, "
          f"r_rb={r['r_rb']:.3f}")
        P(f"   Prueba según plan: {r['prueba']}")
    if mm:
        P(f"\nH2 (logística mixta, (1|sujeto)+(1|ítem), lme4): beta={mm['h2_beta']:.3f} (EE {mm['h2_se']:.3f}), "
          f"z={mm['h2_z']:.3f}, p unilateral={mm['h2_p_unilateral']:.2e}, OR={mm['h2_OR']:.1f} "
          f"[IC95% {mm['h2_OR_ic_inf']:.1f}; {mm['h2_OR_ic_sup']:.1f}], DE sujeto={mm['h2_de_sujeto']:.2f}, "
          f"DE ítem={mm['h2_de_item']:.2f}, singular={mm['h2_singular']}, obs={int(mm['h2_n_obs'])}")
        P(f"Complementario, todos los ítems (logística mixta): OR={mm['global_OR']:.2f} "
          f"[IC95% {mm['global_OR_ic_inf']:.2f}; {mm['global_OR_ic_sup']:.2f}], z={mm['global_z']:.2f}, "
          f"p unilateral={mm['global_p_unilateral']:.2e}")
    if g:
        P(f"\nH2 (logística, GEE por sujeto): beta={g['beta']:.3f} (EE {g['se']:.3f}), z={g['z']:.3f}, "
          f"p unilateral={g['p_unilateral']:.6f}, OR={g['OR']:.2f} "
          f"[IC95% {g['OR_ic_inf']:.2f}; {g['OR_ic_sup']:.2f}], obs={g['n_obs']}")

    P("\nResumen con Holm:")
    etiquetas = ["H1 exactitud global", "H2 acierto espurio", "H3 latencia", "H4 Raw TLX"]
    for et, r, p, pa in zip(etiquetas, (h1, h2w, h3, h4), pvals, padj):
        es_h2 = et.startswith("H2") and h2_tipo != "wilcoxon"
        prueba = {"mixto": "Logística mixta", "gee": "Logística GEE"}.get(h2_tipo) if es_h2 else r["prueba"]
        P(f"  {et}: prueba={prueba}, p={p:.5f}, p_Holm={pa:.5f} -> "
          f"{'RECHAZA H0' if pa < ALPHA else 'no rechaza H0'}")

    # ---------------- Exploratorios ----------------
    P("\n--- Análisis exploratorios ---")
    sc = prueba_pareada(df["A_exactitud_solo_clase"], df["B_exactitud_solo_clase"], "solo clase")
    P(f"Exactitud solo por clase (B-A): media={sc['dif_media']:.2f}; bilateral Wilcoxon "
      f"p={stats.wilcoxon(df['B_exactitud_solo_clase'], df['A_exactitud_solo_clase']).pvalue:.4f}")
    rd = df["B_rendimiento"] - df["A_rendimiento"]
    P(f"Rendimiento percibido (confianza declarada) B-A: media={rd.mean():.2f}, mediana={rd.median():.2f}; "
      f"Wilcoxon bilateral p={stats.wilcoxon(df['B_rendimiento'], df['A_rendimiento']).pvalue:.4f}")

    # Orden: exactitud por posición de bloque, y diferencia B-A según orden
    for p in ("A", "B"):
        v1 = df.loc[df[f"{p}_block_number"] == 1, f"{p}_exactitud_global"]
        v2 = df.loc[df[f"{p}_block_number"] == 2, f"{p}_exactitud_global"]
        mw = stats.mannwhitneyu(v1, v2)
        P(f"Orden [{p}]: bloque 1 media={v1.mean():.2f}, bloque 2 media={v2.mean():.2f}; "
          f"Mann-Whitney p={mw.pvalue:.4f}")
    dA = df.loc[df["orden"] == "A primero"]
    dB = df.loc[df["orden"] == "B primero"]
    da = dA["B_exactitud_global"] - dA["A_exactitud_global"]
    db = dB["B_exactitud_global"] - dB["A_exactitud_global"]
    P(f"Efecto B-A en exactitud: si A primero={da.mean():.2f}, si B primero={db.mean():.2f}; "
      f"Mann-Whitney p={stats.mannwhitneyu(da, db).pvalue:.4f}")
    # Conjunto
    s1 = df["B_set_id"] == 1
    P(f"Exactitud por conjunto: Set1 A={df.loc[df['A_set_id'] == 1, 'A_exactitud_global'].mean():.2f} "
      f"B={df.loc[s1, 'B_exactitud_global'].mean():.2f}; "
      f"Set2 A={df.loc[df['A_set_id'] == 2, 'A_exactitud_global'].mean():.2f} "
      f"B={df.loc[~s1, 'B_exactitud_global'].mean():.2f}")
    # Perfil
    df["dif_exac"] = df["B_exactitud_global"] - df["A_exactitud_global"]
    for c in ("academic_level", "ai_experience", "dog_breed_knowledge"):
        P(f"Diferencia B-A en exactitud por {c}:")
        for k, v in df.groupby(c)["dif_exac"]:
            P(f"   {k}: n={len(v)}, media={v.mean():.2f}")

    # ---------------- Figuras ----------------
    fig_pareada(df, "exactitud_global", "Exactitud global", "Decisiones correctas (%)",
                cf, "fig1_exactitud_global", ylim=(30, 100), fmt="{:.1f}%")
    fig_estratos(df, cf)
    fig_panel_principal(df, cf)
    fig_pareada(df, "cr_mw_tasa_acierto", "Acierto espurio (C✓M✗)", "Rechazos correctos (%)",
                cf, "fig2b_acierto_espurio", ylim=(-5, 105), fmt="{:.0f}%")
    fig_pareada(df, "lat_s", "Mediana de latencia por ítem", "Segundos",
                cf, "fig3_latencia", fmt="{:.2f} s")
    fig_pareada(df, "raw_tlx_score", "Carga subjetiva (Raw NASA-TLX)", "Puntaje (0–100)",
                cf, "fig4_tlx_global", ylim=(0, 70), fmt="{:.1f}")
    fig_tlx_subescalas(df, cf)
    fig_qq(df, [("exactitud_global", "H1 Exactitud"), ("cr_mw_tasa_acierto", "H2 Espurio"),
                ("lat_s", "H3 Latencia"), ("raw_tlx_score", "H4 TLX")], cf)
    fig_orden(df, cf)
    fig_sens_espec(df, cf)
    if items is not None:
        fig_items(items, cf)
        fig_latencias_item(items, cf)

    # ---------------- Datos ----------------
    df.to_csv(os.path.join(salida, "datos_por_participante.csv"), index=False)

    texto = "\n".join(out)
    with open(os.path.join(salida, "resultados.txt"), "w", encoding="utf-8") as f:
        f.write(texto + "\n")
    print(texto)
    print(f"\nFiguras en {cf}/")


if __name__ == "__main__":
    main()
