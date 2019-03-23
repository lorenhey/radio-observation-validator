# radio-observation-validator

[Español](#español) · [English](#english)

---

## Español

Herramienta en Python para validar archivos de observaciones radioastronómicas single-dish (`SDFITS`, `FITS` y `CSV`) antes de analizarlos.

### Qué verifica

- Lectura y hash SHA-256 de archivos `SDFITS`/`FITS` (tablas binarias vía Astropy) y `CSV`.
- Monotonicidad temporal (saltos retrógrados y timestamps duplicados) y huecos entre integraciones.
- Uniformidad del eje de frecuencias, canales duplicados y declaración del marco espectral.
- Canales muertos (varianza cero a lo largo del tiempo).
- Presencia de coordenadas del objetivo.

### Instalación

Requiere Python >= 3.12.

```bash
uv sync
```

O con `pip`:

```bash
pip install -e .
```

### Uso

CLI:

```bash
rov validate observacion.sdfits
rov validate espectro.csv
rov demo
```

Python:

```python
from radio_observation_validator import (
    SDFITSReader,
    ValidationRunner,
    get_generic_single_dish_profile,
)

obs = SDFITSReader().read("observacion.sdfits")
obs = ValidationRunner(get_generic_single_dish_profile()).validate(obs)
for finding in obs.findings:
    print(finding.severity.value, finding.category.value, finding.description)
```

### Tests

```bash
pytest tests/ -v
```

### Licencia

Obra original dedicada al dominio público bajo [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) (ver [LICENSE](LICENSE)). Las dependencias externas instaladas por `pip`/`uv` conservan sus licencias originales.

---

## English

Python tool for validating single-dish radio astronomy observation files (`SDFITS`, `FITS`, and `CSV`) before scientific analysis.

### What it checks

- Reading and SHA-256 hashing of `SDFITS`/`FITS` (binary tables via Astropy) and `CSV` files.
- Temporal monotonicity (backward jumps and duplicate timestamps) and gaps between integrations.
- Frequency axis uniformity, duplicate channels, and spectral reference frame declaration.
- Dead channels (zero variance across time).
- Presence of target coordinates.

### Installation

Requires Python >= 3.12.

```bash
uv sync
```

Or with `pip`:

```bash
pip install -e .
```

### Usage

CLI:

```bash
rov validate observacion.sdfits
rov validate espectro.csv
rov demo
```

Python:

```python
from radio_observation_validator import (
    SDFITSReader,
    ValidationRunner,
    get_generic_single_dish_profile,
)

obs = SDFITSReader().read("observacion.sdfits")
obs = ValidationRunner(get_generic_single_dish_profile()).validate(obs)
for finding in obs.findings:
    print(finding.severity.value, finding.category.value, finding.description)
```

### Tests

```bash
pytest tests/ -v
```

### License

Original work dedicated to the public domain under [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) (see [LICENSE](LICENSE)). External dependencies installed via `pip`/`uv` retain their original licenses.
