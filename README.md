# radio-observation-validator (ROV)

[![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-Live%20Workbench-06b6d4?style=flat&logo=github)](https://lorenhey.github.io/radio-observation-validator/)
[![Version](https://img.shields.io/badge/version-2.0.0-38bdf8?style=flat&logo=semver)](https://github.com/lorenhey/radio-observation-validator/releases/tag/v2.0.0)
[![Python](https://img.shields.io/badge/python-3.12%2B-blue?style=flat&logo=python)](https://python.org)
[![Tests](https://img.shields.io/badge/tests-7%2F7%20passing-10b981?style=flat&logo=pytest)](https://github.com/lorenhey/radio-observation-validator)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

> **Barrera sanitaria y control metrológico entre adquisición y análisis científico en radioastronomía.**  
> Workbench interactivo en cliente (HTML5, Canvas 2D, Web Audio API, KaTeX) y motor CLI/Python para validación de cabeceras FITS/SDFITS, monotonicidad temporal, uniformidad espectral, detección robusta de RFI mediante estimadores MAD y cálculo de Kurtosis espectral.

---

## Acceso al Workbench Web Interactivo

Podés acceder directamente a la aplicación web client-side (sin backend, 100% en el navegador) en:
👉 **[https://lorenhey.github.io/radio-observation-validator/](https://lorenhey.github.io/radio-observation-validator/)**

### Características del Workbench Web (v2.0.0)
- **Inspección Espectral y RFI (Canvas 2D):** Visualizador de alta densidad con retículo dinámico, envolvente de corte robusto ($\text{Mediana} + k\sigma_{\text{robust}}$), bandas translúcidas de canales contaminados y crosshair con lectura en tiempo real.
- **Auditoría Metrológica de Metadatos:** Verificación de coordenadas astronómicas ICRS J2000 (Ascensión Recta en $[0, 360)^\circ$, Declinación en $[-90, +90]^\circ$), elevación sobre el horizonte ($\text{El} \ge 12^\circ$), tiempos de exposición y espaciado espectral.
- **Detección de Anomalías de Hardware:** Identificación de canales muertos ($\text{var} = 0$ o amplitud nula) y saturación no lineal del conversor ADC (clipping).
- **Laboratorio Acústico de Sonificación (Web Audio API):**
  - *Ruido Cósmico:* Ruido térmico gaussiano no correlacionado.
  - *Portadora RFI:* Silbido senoidal continuo de banda estrecha.
  - *Pulsos Radar:* Ráfagas periódicas impulsivas de alta energía (4 Hz).
  - *Mitigación Notch:* Filtrado digital en tiempo real de armónicos parásitos.
- **Terminal Shell Emulada (`rov:~$`):** Consola interactiva con comandos `catalog`, `load`, `validate`, `threshold`, `kurtosis`, `sonify`, `status`, `export` y `clear`.
- **Catálogo Benchmark Integrado:** 6 perfiles astronómicos con anomalías realistas inyectadas (FAST 21 cm H I, SDR con RFI 4G/LTE, Dish con saltos temporales, apuntamiento bajo horizonte, saturación ADC, Galaxia de Andrómeda M31).
- **Importación y Exportación:** Soporte drag & drop para perfiles JSON/CSV y exportación de reportes de auditoría en JSON y series temporales en CSV.

---

## Fundamentos Matemáticos y Metrológicos

### 1. Estimador Robusto MAD (Median Absolute Deviation)
El estimador clásico de desviación estándar $\sigma = \sqrt{\frac{1}{N}\sum(x_i - \mu)^2}$ es extremadamente vulnerable a picos aislados de RFI. ROV implementa la dispersión robusta no paramétrica:

$$\text{MAD} = \text{median}(|y_i - \text{median}(y)|)$$

$$\sigma_{\text{robust}} = 1.4826 \cdot \text{MAD}$$

Un canal de frecuencia se marca como contaminado por RFI si satisface:

$$y_i > \text{median}(y) + k \cdot \sigma_{\text{robust}}$$

*(donde $k$ es el umbral configurable, nominalmente $k = 4.0\sigma$)*.

### 2. Exceso de Kurtosis Espectral
Para distinguir ruido térmico blanco de transmisiones moduladas o radares pulsados, se computa el cuarto momento estandarizado:

$$K = \frac{M_4}{M_2^2} - 3 = \frac{\frac{1}{N}\sum (y_i - \mu)^4}{\left[\frac{1}{N}\sum (y_i - \mu)^2\right]^2} - 3$$

Un valor $K > 4.0$ activa una alerta por comportamiento no gaussiano e interferencia impulsiva severa.

---

## Uso de la CLI en Python

### Instalación
```bash
# Vía uv (recomendado)
uv pip install radio-observation-validator

# O en entorno virtual estándar
pip install radio-observation-validator
```

### Ejecución de Auditoría
```bash
# Validar observación SDFITS o FITS
rov validate observation_scan.fits

# Validar espectro en formato CSV
rov validate spectrum.csv

# Ejecutar demo con fallos sintéticos inyectados
rov demo
```

### Salida Típica de la CLI
```text
Validation Findings
+-----------------------------------------------------------------------------+
| Category   | Severity | Impact        | Description                         |
|------------+----------+---------------+-------------------------------------|
| TIME       | WARNING  | LOCALIZED     | Detected 1 temporal gaps larger     |
|            |          |               | than expected integration time.     |
| INSTRUMENT | WARNING  | LOCALIZED     | Found 4 dead channels (zero         |
|            |          |               | variance).                          |
| POINTING   | INFO     | INFORMATIONAL | Target coordinates are not          |
|            |          |               | provided.                           |
+-----------------------------------------------------------------------------+

Science readiness: PASS WITH WARNINGS (Score: 88%)
```

---

## Ejecución de Tests Automatizados

La suite de tests valida exhaustivamente el motor de reglas metrológicas:
```bash
# Ejecutar tests con pytest
pytest tests/ -v
```
Resultado verificado:
```text
tests/test_core.py::test_basic_import PASSED
tests/test_validation_engine.py::test_time_monotonicity_backward PASSED
tests/test_validation_engine.py::test_time_monotonicity_duplicates PASSED
tests/test_validation_engine.py::test_time_gaps PASSED
tests/test_validation_engine.py::test_spectral_grid_uniformity PASSED
tests/test_validation_engine.py::test_dead_channels PASSED
tests/test_validation_engine.py::test_validation_runner PASSED

============================== 7 passed in 0.18s ==============================
```

---

## Arquitectura de Software

```
radio-observation-validator/
├── index.html                   # Interfaz de usuario interactiva y KaTeX
├── css/
│   └── style.css                # Tema dark observatory y componentes UI
├── js/
│   ├── rov-engine.js            # Motor de metrología, MAD, Kurtosis y Web Audio
│   ├── rov-catalog.js           # Catálogo con 6 observaciones benchmark
│   ├── rov-plotter.js           # Renderizador Canvas 2D de alta resolución
│   ├── rov-cli.js               # Shell emulado en navegador (rov:~$)
│   └── rov-app.js               # Controlador reactivo y gestión de estado
├── src/radio_observation_validator/
│   ├── rules/                   # Reglas de validación en Python (Time, Freq, Pointing)
│   ├── parsers/                 # Lectores de FITS, SDFITS y CSV
│   └── cli/                     # Punto de entrada CLI (rov)
├── tests/                       # Suite de tests unitarios y de integración
└── .github/workflows/
    └── deploy.yml               # Despliegue continuo automático a GitHub Pages
```

---

## Licencia

Distribuido bajo licencia open source [MIT](LICENSE). Desarrollado por **Loren Hey** ([@lorenhey](https://github.com/lorenhey)).
