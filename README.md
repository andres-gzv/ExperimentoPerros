# Plataforma Experimental: Validación de Salidas de Clasificadores de Imágenes

Plataforma web desarrollada para la investigación académica de la **Escuela de Ingeniería Informática de la Universidad de Valparaíso** sobre cómo las personas evalúan las decisiones de modelos de visión artificial con y sin mapas de atención explicables.

Tecnologías utilizadas:
- **Node.js** y **TypeScript**
- **React 19** + **Vite**
- **Tailwind CSS**
- **Supabase** (PostgreSQL, RLS y funciones atómicas)

---

## 🚀 Inicio Rápido

### 1. Iniciar el servidor de desarrollo
```bash
npm run dev
```
La aplicación estará disponible inmediatamente en `http://localhost:3000`.

> **Nota sobre modo de prueba local:** Si aún no has configurado tus credenciales de Supabase en `.env`, la plataforma funcionará automáticamente en **Modo Local / Demo**, guardando los contadores y respuestas en memoria / `localStorage`, lo que te permite probar toda la experiencia de usuario y flujo de los bloques inmediatamente.

---

## 🗄️ Conexión con Supabase

1. Crea un proyecto en [Supabase](https://supabase.com).
2. Ve al **SQL Editor** de tu proyecto en Supabase, copia y pega el contenido del archivo [`supabase_schema.sql`](./supabase_schema.sql) y ejecútalo ("Run").
   - Esto creará las 5 tablas necesarias: `block_condition_counters`, `experiments`, `block_results`, `item_responses` y `survey_responses`.
   - Inicializará los 4 contadores en `0`: `set1_con_mapa`, `set1_sin_mapa`, `set2_con_mapa`, `set2_sin_mapa`.
   - Configurará las políticas de seguridad RLS para inserción y lectura anónima.
3. Copia tus claves desde **Project Settings -> API** y colócalas en tu archivo [`.env`](./.env):
   ```env
   VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
   VITE_SUPABASE_ANON_KEY=tu-anon-key-aqui
   ```
4. Reinicia el servidor con `npm run dev`. Verás el badge verde en la barra superior indicando **"Supabase Conectado"**.

---

## 📁 Estructura de Archivos y Sets

La plataforma lee directamente las carpetas del proyecto:

```
ExpAprendizajeAtajos/
├── referencias/                   # Imágenes de referencia de las razas
│   └── {clasificacion}.jpg        # ej: Golden Retriever.jpg, Boxer.jpg
├── sets/
│   ├── set1/
│   │   ├── config.json            # Configuración de las imágenes del set 1
│   │   ├── imagenes/              # Fotos originales de perros: {id}.jpg (o .png)
│   │   └── mapas/                 # Mapas de calor de atención: {id}.jpg (o .png)
│   └── set2/
│       ├── config.json            # Configuración de las imágenes del set 2
│       ├── imagenes/              # Fotos originales de perros: {id}.jpg (o .png)
│       └── mapas/                 # Mapas de calor de atención: {id}.jpg (o .png)
```

### Formato de `config.json`
El archivo `config.json` de cada set define los 30 ítems:
```json
{
  "1": {
    "clasificacion": "Golden Retriever",
    "certeza": 92,
    "estrato": "cr_mr"
  },
  "2": {
    "clasificacion": "Siberian Husky",
    "certeza": 88,
    "estrato": "cr_mw"
  }
}
```

#### Estratos posibles:
- `cr_mr`: **Class Right, Map Right** (único estrato esperado a ser **Aceptado**).
- `cr_mw`: **Class Right, Map Wrong** (atajo / correlación espuria, esperado a ser **Rechazado**).
- `cw_mr`: **Class Wrong, Map Right** (clase errónea, esperado a ser **Rechazado**).
- `cw_mw`: **Class Wrong, Map Wrong** (clase y explicación erróneas, esperado a ser **Rechazado**).

*(Si aún no has colocado todos los 30 archivos o tu `config.json` está en borrador, la plataforma genera automáticamente elementos balanceados de prueba para permitir la ejecución completa de los 30 ítems sin interrumpir el flujo).*

---

## 🔬 Flujo del Experimento

1. **Pantalla Inicial:**
   - Título: *"Estudio sobre validación de salidas de clasificadores de imágenes"*.
   - Botón *"Entrar"*.
2. **Consentimiento Informado:**
   - Mensaje oficial de la Escuela de Ingeniería Informática (UV).
   - Casilla obligatoria `[ ✓ ]` para habilitar el botón *"Continuar"*.
3. **Perfil del Participante:**
   - Pregunta 1: *Nivel académico actual* (selección única).
   - Pregunta 2: *Experiencia previa con IA/ML* (selección única).
   - Botón *"Comenzar primer bloque"*.
4. **Asignación Balanceada de Condición (Bloque 1):**
   - Consulta a Supabase cuál de las 4 condiciones tiene menor número de pruebas acumuladas:
     - `set1_con_mapa`
     - `set1_sin_mapa`
     - `set2_con_mapa`
     - `set2_sin_mapa`
   - En caso de empate, selecciona aleatoriamente una de las menores.
5. **Bloque 1 (30 imágenes aleatorias):**
   - Cronómetro del bloque completo (en ms, oculto).
   - Cronómetro de latencia por ítem (en ms, oculto).
   - Muestra imagen original, referencia de raza, clasificación y porcentaje de certeza. El mapa de atención solo se muestra si la condición es "con mapa".
   - Botones *"Aceptar"* y *"Rechazar"* (con atajos de teclado `A` y `R`).
   - Al finalizar la imagen 30, se calculan las métricas y se almacenan automáticamente en Supabase junto a las 30 respuestas y tiempos.
6. **Cuestionario Intermedio:**
   - Sección de carga mental (lista para integrar el instrumento final).
   - Al presionar *"Comenzar segundo bloque"*, se almacenan los datos de la encuesta.
7. **Bloque 2 (Condición Opuesta):**
   - Se invierte el set y la presencia de mapa:
     - Si B1 fue Set 1 con mapa ➔ B2 es Set 2 sin mapa.
     - Si B1 fue Set 1 sin mapa ➔ B2 es Set 2 con mapa.
     - Si B1 fue Set 2 con mapa ➔ B2 es Set 1 sin mapa.
     - Si B1 fue Set 2 sin mapa ➔ B2 es Set 1 con mapa.
   - Mide nuevo cronómetro total y tiempos por ítem.
   - Guarda resultados y métricas al finalizar.
8. **Cuestionario Final:**
   - Cuestionario de cierre. Al presionar *"Finalizar"*, se guardan las respuestas y se marca el experimento como completado.
9. **Pantalla de Agradecimiento:**
   - Agradecimiento formal institucional y código anónimo de sesión.

---

## 📊 Métricas Calculadas y Almacenadas por Bloque

Al terminar cada bloque se calculan y guardan automáticamente las 6 métricas:
1. **Exactitud global:** Porcentaje total de decisiones correctas (`Aceptar` en `cr_mr`, `Rechazar` en cualquier otro).
2. **Exactitud en atajos:** Porcentaje de rechazados en ítems del estrato `cr_mw`.
3. **Sensibilidad:** Porcentaje de aceptados correctos en ítems `cr_mr`.
4. **Especificidad:** Porcentaje de rechazados correctos en ítems `cw_mw`, `cr_mw`, `cw_mr`.
5. **Exactitud considerando solo clase:** Porcentaje de acierto considerando aceptable cualquier estrato `cr` (`cr_mr`, `cr_mw`) y rechazable `cw`.
6. **Mediana de latencia por item:** Mediana de los tiempos de reacción en milisegundos de los ítems del bloque.
