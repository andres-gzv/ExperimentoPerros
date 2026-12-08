# Análisis: Impacto de los mapas de atención en la validación humana de clasificadores

Datos y código del análisis estadístico del experimento reportado en el informe de la Evaluación 3 (DCIA-201, Escuela de Ingeniería Informática, Universidad de Valparaíso).

Con estos archivos se pueden reproducir todas las tablas, figuras y pruebas de hipótesis de la Sección 4 del informe.

## Resumen del experimento

- **Diseño:** intra-sujeto, con contrabalanceo de orden y conjunto en cuatro secuencias (S1–S4).
- **Condiciones:**
  - **A (control):** imagen, raza predicha, confianza del modelo y foto de referencia de la raza.
  - **B (tratamiento):** lo mismo que A, más el mapa de atención.
- **Estímulos:** 60 salidas de un clasificador de razas de perros (Stanford Dogs), repartidas en dos conjuntos de 30.
- **Estratos:** cada salida pertenece a uno, según si la clase es correcta (C) y si el mapa es coherente (M):

  | Código | Estrato | Decisión correcta |
  |---|---|---|
  | `cr_mr` | C✓M✓ | Aceptar |
  | `cr_mw` | C✓M✗ (acierto espurio) | Rechazar |
  | `cw_mr` | C✗M✓ | Rechazar |
  | `cw_mw` | C✗M✗ | Rechazar |

- **Participantes:** 26 sesiones completadas, de las cuales 24 son válidas (6 por secuencia).

## Estructura

```
analisis/
├── README.md
├── analisis_experimento.py      # análisis principal (Python)
├── modelo_mixto_h2.R            # modelo logístico mixto para H2 (R + lme4)
├── datos/
│   ├── experimento_gradcam_ancho.csv   # una fila por sesión (26 filas)
│   └── item_responses.csv              # una fila por respuesta (1.560 filas)
└── salida/                      # resultados generados por el script
    ├── resultados.txt               # todos los números del análisis
    ├── modelo_mixto.txt             # salida del modelo mixto (R)
    ├── datos_por_participante.csv   # métricas por participante válido (base de H1, H3 y H4)
    ├── respuestas_por_item.csv      # respuestas válidas con condición e ítem (base de H2)
    └── figuras/                     # figuras en PNG
```

## Cómo reproducir el análisis

### Requisitos

- **Python** 3.9 o superior, con estas bibliotecas:
  ```
  pip install pandas numpy scipy matplotlib statsmodels
  ```
- **R** 4.x con el paquete `lme4`. Solo se usa para el modelo mixto de H2:
  ```r
  install.packages("lme4")
  ```

Versiones usadas para generar los resultados del informe: Python 3.13, pandas 3.0, NumPy 2.5, SciPy 1.18, Matplotlib 3.11, statsmodels 0.15, R 4.3.3 y lme4 1.1-35.

### Ejecución

Desde la carpeta `analisis/`:

```
python3 analisis_experimento.py datos/experimento_gradcam_ancho.csv --items datos/item_responses.csv --salida salida
```

El script hace todo el proceso:
1. Filtra las sesiones ilegítimas.
2. Calcula la estadística descriptiva.
3. Revisa los valores atípicos.
4. Ejecuta las pruebas de hipótesis con ajuste de Holm.
5. Llama a `modelo_mixto_h2.R` para H2.
6. Genera las figuras y los archivos de resultados en `salida/`.

> **Sin R instalado**, el script sigue funcionando, pero H2 se calcula con una regresión logística GEE agrupada por sujeto. Eso da un OR ≈ 19 en vez del OR ≈ 68 del modelo mixto, porque el GEE estima el efecto promedio de la población y el modelo mixto el efecto dentro de cada sujeto. Los resultados del informe corresponden al modelo mixto.
>
> **Sin `--items`**, no se calculan el modelo mixto, la revisión de latencias por ítem ni las figuras 9 y 10.

## Correspondencia con el informe

| Informe | Archivo |
|---|---|
| Tabla 3 (descriptiva) y Tabla 4 (pruebas de hipótesis) | `salida/resultados.txt` |
| Fig. 1 (panel: exactitud, latencia, TLX) | `salida/figuras/fig_panel_principal.png` |
| Fig. 2 (exactitud por estrato) | `salida/figuras/fig2_exactitud_por_estrato.png` |
| Gráficos Q-Q (Sección 4.4, supuestos) | `salida/figuras/fig6_qq_diferencias.png` |
| Atípicos y análisis de sensibilidad (Sección 4.3) | `salida/resultados.txt` |
| Modelo mixto de H2 (Sección 4.4) | `salida/modelo_mixto.txt` |

Las demás figuras (`fig1`–`fig10`) son complementarias: muestran cada variable por separado, las subescalas del TLX, el efecto de orden, la sensibilidad frente a la especificidad, y la exactitud y latencia por ítem.

## Diccionario de datos

### `datos/item_responses.csv` (una fila por respuesta)

| Columna | Descripción |
|---|---|
| `id` | Identificador de la respuesta |
| `experiment_id` | Identificador aleatorio de la sesión (no identifica a la persona) |
| `block_result_id` | Identificador del bloque |
| `block_number` | Posición del bloque en la sesión (1 o 2) |
| `item_index` | Orden de presentación del ítem dentro del bloque |
| `image_id` | Número de la imagen dentro de su conjunto (1–30) |
| `clasificacion` | Raza predicha por el modelo |
| `certeza` | Confianza del modelo mostrada al participante (%) |
| `estrato` | `cr_mr`, `cr_mw`, `cw_mr` o `cw_mw` (ver tabla de estratos) |
| `decision` | Respuesta del participante: `Aceptar` o `Rechazar` |
| `is_correct` | Si la decisión coincide con la decisión correcta del estrato |
| `latency_ms` | Tiempo desde que aparece el estímulo hasta la decisión (ms) |

La condición (A/B) y el conjunto de cada bloque no vienen en este archivo. Se obtienen cruzando `experiment_id` y `block_number` con el archivo ancho, y el script lo hace automáticamente. Cada ítem se identifica como `S<conjunto>_<image_id>`.

### `datos/experimento_gradcam_ancho.csv` (una fila por sesión)

En este archivo, `sin_mapa` corresponde a la condición A y `con_mapa` a la condición B.

| Columna o prefijo | Descripción |
|---|---|
| `experiment_id` | Identificador aleatorio de la sesión |
| `academic_level`, `ai_experience`, `dog_breed_knowledge` | Perfil declarado del participante |
| `es_legitimo`, `motivo_ilegitimo` | Resultado de las reglas de legitimidad y su motivo |
| `secuencia_exacta` | Secuencia asignada (S1–S4) |
| `sin_mapa_*` / `con_mapa_*` | Métricas del bloque sin mapa (A) / con mapa (B) |
| `…_block_number`, `…_set_id` | Posición del bloque (1 o 2) y conjunto de imágenes (1 o 2) |
| `…_total_time_ms` | Duración total del bloque (ms) |
| `…_exactitud_global`, `…_sensibilidad`, `…_especificidad` | Métricas de decisión (%) |
| `…_exactitud_solo_clase` | Exactitud si se considera correcta toda salida con raza correcta (%) |
| `…_mediana_latencia_ms` | Mediana de latencia por ítem del bloque (ms) |
| `…_<estrato>_tasa_acierto`, `…_<estrato>_correct_count` | Acierto por estrato (%) y número de aciertos |
| `…_raw_tlx_score` | Puntaje Raw NASA-TLX: media de 6 subescalas, con rendimiento invertido |
| `…_demanda_mental`, `…_demanda_fisica`, `…_demanda_temporal`, `…_esfuerzo`, `…_nivel_frustracion` | Subescalas del TLX (0–100) |
| `…_rendimiento` / `…_rendimiento_invertido` | Rendimiento percibido (0 = muy malo, 100 = muy bueno) y su inverso (100 − x) |
| `…_tlx_comments` | Comentario libre opcional del participante |
| `diff_con_vs_sin_*` | Diferencias B − A precalculadas por la plataforma |
| `h4_tlx_*` | Prueba de H4 calculada por la plataforma con las 26 sesiones. **No se usa:** el informe usa las 24 válidas |

## Notas

- **Exclusiones:** se excluyen las sesiones con `es_legitimo = false`. Hay 2: una por una racha de 22 respuestas "Aceptar" seguidas y otra por 27 de 30 respuestas "Aceptar". Se conservan en los datos para que la exclusión se pueda verificar.
- **Anonimato:** los datos no contienen nombres, correos ni otros datos identificadores. Cada sesión se identifica solo por un código aleatorio.
- **Licencia y uso:** los datos se usan exclusivamente con fines de investigación y docencia, según el consentimiento informado (Anexo A del informe).
