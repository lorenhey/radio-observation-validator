# radio-observation-validator (ROV)

[![License: CC0-1.0](https://img.shields.io/badge/License-CC0%201.0%20Universal-lightgrey.svg)](https://creativecommons.org/publicdomain/zero/1.0/)

Inspector técnico y metrológico para validar la integridad de archivo, datos, metadatos, tiempo, grilla espectral, hardware y RFI en observaciones radioastronómicas *single-dish* antes del análisis científico.

Su propósito es responder de forma verificable: *¿se puede confiar en estos datos para analizarlos, qué falta o está corrupto, qué subconjunto sigue siendo utilizable y cuál es la evidencia?* No es un programa de reducción ni corrige o inventa metadatos silenciosamente.

Sitio web estático (GitHub Pages): <https://lorenhey.github.io/radio-observation-validator/>

---

## Principios de evaluación

- **Separación por capas:** evalúa por separado validez de archivo, integridad de datos (`NaN`/`Inf`, desajustes dimensionales), metadatos y apuntamiento, consistencia instrumental, consistencia temporal, consistencia espectral, calibración/unidades y calidad/RFI.
- **Estados discretos sin puntaje porcentual:** utiliza `PASS`, `PASS WITH WARNINGS`, `PARTIALLY USABLE`, `FAIL`, `UNKNOWN` y `NOT EVALUABLE`.
- **`UNKNOWN` explícito:** si falta el marco espectral, la escala de tiempo, la unidad física o el nivel de calibración, se reporta como `UNKNOWN` sin asumir valores por defecto (por ejemplo, nunca se asume UTC ni Kelvin sin calibración válida).
- **Distinción de evidencia:** cada hallazgo distingue `OBSERVED`, `DERIVED`, `RULE_RESULT` o `HYPOTHESIS`.

---

## Inspector web (HTML, CSS y JS puros, sin dependencias CDN)

La interfaz publicada en GitHub Pages corre íntegramente en el navegador:

- **6 casos de referencia deterministas:** FAST 21 cm calibrado limpio, SDR urbano con 3 portadoras RFI estrechas (en `ADU`), escaneo con hueco temporal de 8 s + canales muertos + marco `UNKNOWN`, fallo de apuntamiento (RA fuera de `[0°, 360°)` y elevación baja), saturación de ADC con recorte plano, y M31 con línea H I ancha desplazada por corrimiento Doppler.
- **Carga local de archivos `CSV`, `TSV`, `TXT` y `JSON`:** detecta filas malformadas y valores `NaN`/`Inf`, preservando como `UNKNOWN` cualquier unidad o cabecera no declarada.
- **Inspección gráfica en Canvas 2D:** vista de perfil espectral (con línea base por mediana móvil local, envolvente `base + k·σ_rob`, frecuencia de reposo `ν₀` y canales marcados) y vista de secuencia de intervalos temporales `Δt_i`.
- **Auditoría de cabecera y sensibilidad:** permite editar elevación, integración, coordenadas, marco espectral, escala temporal, unidad de intensidad y calibración para verificar en vivo el comportamiento de las reglas.
- **Exportación:** manifiesto de auditoría en JSON (`rov_manifest_*.json`) y máscara de canales en CSV (`rov_mask_*.csv`).

---

## Fundamentos metrológicos

### 1. Residuos respecto de mediana móvil local y dispersión robusta

Para evitar marcar líneas espectrales astronómicas anchas (como la emisión de H I 21 cm) como interferencia de banda estrecha, el inspector estima primero una línea base local `b_i` mediante mediana móvil sobre una ventana impar acotada de canales finitos no nulos y evalúa los residuos `r_i = y_i - b_i`:

```text
MAD   = median(|r_i - median(r)|)
σ_rob = 1.4826 × MAD
```

Un canal se marca como candidato a RFI estrecha cuando `r_i > k · σ_rob` (umbral configurable, nominal `k = 4.0`).

### 2. Exceso de curtosis de residuos

```text
K = M_4 / M_2² - 3
```

Para ruido térmico gaussiano `K ≈ 0`; valores `K > 4.0` señalan colas pesadas compatibles con pulsos no térmicos o recorte de amplitud.

---

## Uso de la CLI en Python

Para auditar archivos **FITS / SDFITS** reales (con inspección de tablas binarias mediante Astropy y hash SHA-256) y tablas CSV desde consola:

### Instalación

```bash
# Con uv
uv sync

# O con pip en entorno virtual
pip install -e .
```

### Comandos

```bash
# Validar una observación SDFITS, FITS o CSV
rov validate observacion.sdfits
rov validate espectro.csv

# Ejecutar demostración con fallos sintéticos controlados
rov demo
```

---

## Tests automatizados

```bash
pytest tests/ -v
```

---

## Estructura del repositorio

```text
radio-observation-validator/
├── index.html                   # Inspector técnico web (sin CDN externos)
├── favicon.svg                  # Ícono vectorial local
├── css/
│   └── style.css                # Hoja de estilos blanco/negro clásicos (Sistema / Oscuro / Claro)
├── js/
│   ├── rov-engine.js            # Motor de validación por capas, MAD local, curtosis y estados
│   ├── rov-catalog.js           # 6 casos de referencia sintéticos con PRNG determinista
│   ├── rov-plotter.js           # Gráficos Canvas 2D (perfil espectral e intervalos Δt)
│   └── rov-app.js               # Controlador de interfaz, carga local y exportación JSON/CSV
├── src/radio_observation_validator/
│   ├── models/                  # Entidades Pydantic y enumeraciones de estado/evidencia
│   ├── parsers/                 # Lectores FITS/SDFITS y CSV
│   ├── rules/                   # Reglas temporales, espectrales y de metadatos
│   ├── validators/              # Ejecutor de perfiles de validación
│   ├── synthetic.py             # Generador de observaciones sintéticas e inyección de fallos
│   └── cli/                     # Punto de entrada CLI (rov)
├── tests/                       # Suite pytest
├── LICENSE                      # Texto legal oficial CC0 1.0 Universal
└── .github/workflows/
    └── deploy.yml               # Despliegue a GitHub Pages
```

---

## Licencia y propiedad intelectual

- **Obra original de este repositorio** (código Python, inspector web HTML/CSS/JS, tests, casos sintéticos y documentación): dedicada al dominio público bajo **[CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)**. Consultá el texto legal íntegro en [LICENSE](LICENSE).
- **Dependencias externas de Python** (`astropy`, `numpy`, `pandas`, `pydantic`, `pyqtgraph`, `pyside6`, `rich`, `scipy`, `typer`, `pytest`, `pytest-cov`): no están embebidas en este repositorio y se instalan mediante `uv`/`pip`; cada una conserva su propia licencia original.
- El sitio web estático no carga bibliotecas, fuentes ni scripts de terceros desde CDNs.
