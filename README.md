# radio-observation-validator

`radio-observation-validator` verifica que una observación radioastronómica sea internamente coherente antes de utilizarla para análisis: archivos, tiempo, frecuencia, pointing, calibración, canales, RFI y estabilidad instrumental.

## La barrera sanitaria entre adquisición y análisis

Antes de entusiasmarte con una línea o un mapa, ¿los datos están bien?
- ¿El tiempo es coherente y monótono?
- ¿Hay huecos (gaps) en las integraciones?
- ¿La frecuencia está en un grid uniforme?
- ¿Está documentado el *spectral frame* y la convención Doppler?
- ¿La calibración cubre todos los instantes?
- ¿Hay canales muertos o saturados?
- ¿Integra el ruido como se espera de la ecuación radiométrica?

El objetivo de ROV no es hacer ciencia, sino garantizar que los datos estén listos para ella. No repara mágicamente ni interpola; certifica, señala anomalías, y delimita los *safe subsets* para que tu *pipeline* de análisis (`h-line-workbench` u otro) opere sobre terreno firme.

## Instalación

Instalá utilizando `uv` o `pip`:
```bash
uv pip install radio-observation-validator
```
*(Nota: Actualmente requiere Python >= 3.12)*

## Uso rápido

Validar un archivo FITS, SDFITS o CSV:
```bash
rov validate scan.fits
```

Correr la demo técnica con datos sintéticos y fallos inyectados:
```bash
rov demo
```

## Salida de ejemplo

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

Science readiness: PASS WITH WARNINGS
```

## Arquitectura

- **Parsers (`SDFITSReader`, `CSVReader`, etc.)**: Cargan datos a un IR (Intermediate Representation) abstrayendo el formato.
- **Rules (`TimeMonotonicityRule`, `DeadChannelRule`, etc.)**: Implementan la lógica científica y técnica de validación.
- **Profiles**: Agrupan reglas según la intención de la observación (ej. `generic_single_dish`, `hi_21cm`).

## Próximos pasos (Roadmap)
- Exportación del `Observation Passport` y manifiesto estructurado (JSON).
- Reglas de estabilidad de calibración y Tsys.
- Ecuación radiométrica y detección de divergencia de ruido correlacionado.
- Interfaz gráfica base (Time-frequency QC map).
- Soporte extendido para MeasurementSet (vía `python-casacore` opcional).

## Licencia

Distribuido bajo licencia open source MIT.
