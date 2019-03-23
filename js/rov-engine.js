/**
 * Radio Observation Validator (ROV) — Client-side Metrology & QA Engine
 *
 * Pure inspection logic: validates metadata completeness, data integrity,
 * temporal sequence, spectral grid, hardware anomalies and narrowband RFI
 * without altering raw data or inventing missing metadata.
 */

(function (window) {
  'use strict';

  const CONSTANTS = {
    HI_REST_FREQ_HZ: 1420405751.768,
    C_KMS: 299792.458,
    NORMAL_MAD_FACTOR: 1.4826,
    DEFAULT_LOCAL_WINDOW: 21,
    LOW_ELEVATION_DEG: 12.0
  };

  function medianOf(values) {
    if (!values || values.length === 0) return NaN;
    const sorted = Array.from(values).sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0
      ? 0.5 * (sorted[mid - 1] + sorted[mid])
      : sorted[mid];
  }

  function madOf(values, med) {
    if (!values || values.length === 0) return NaN;
    const m = Number.isFinite(med) ? med : medianOf(values);
    const devs = values.map((v) => Math.abs(v - m));
    return medianOf(devs);
  }

  function computeRollingMedian(values, validMask, windowSize) {
    const n = values.length;
    const half = Math.max(2, Math.floor(windowSize / 2));
    const out = new Float64Array(n);

    for (let i = 0; i < n; i++) {
      const start = Math.max(0, i - half);
      const end = Math.min(n - 1, i + half);
      const buf = [];
      for (let j = start; j <= end; j++) {
        if (validMask[j]) buf.push(values[j]);
      }
      out[i] = buf.length > 0 ? medianOf(buf) : NaN;
    }
    return out;
  }

  function formatFreqMHz(hz) {
    return `${(hz / 1e6).toFixed(3)} MHz`;
  }

  class ROVEngine {
    constructor() {
      this.constants = CONSTANTS;
      this.lang = 'es';
    }

    setLanguage(lang) {
      this.lang = lang === 'en' ? 'en' : 'es';
    }

    _tr(es, en) {
      return this.lang === 'en' ? en : es;
    }

    /**
     * Validates file/table ingestion integrity and NaN/Inf presence.
     */
    validateDataIntegrity(obs) {
      const findings = [];
      const freqs = obs.freqsHz || [];
      const ints = obs.intensities || [];
      const n = Math.min(freqs.length, ints.length);

      let nanInfIntensityCount = 0;
      let nanInfFreqCount = 0;
      const nonFiniteIndices = [];

      for (let i = 0; i < freqs.length; i++) {
        if (!Number.isFinite(freqs[i])) nanInfFreqCount++;
      }
      for (let i = 0; i < ints.length; i++) {
        if (!Number.isFinite(ints[i])) {
          nanInfIntensityCount++;
          nonFiniteIndices.push(i);
        }
      }

      if (obs.parseInfo && obs.parseInfo.malformedRows > 0) {
        findings.push({
          id: 'file.rows.malformed',
          finding_type: 'OBSERVED',
          category: 'FILE',
          severity: 'WARNING',
          impact: 'DEGRADING',
          description: this._tr(`Se detectaron ${obs.parseInfo.malformedRows} filas malformadas o incompletas al leer el archivo de entrada.`, `Detected ${obs.parseInfo.malformedRows} malformed or incomplete rows while reading the input file.`),
          rationale: this._tr('Filas con número incorrecto de columnas o valores no numéricos comprometen la integridad de carga.', 'Rows with incorrect column counts or non-numeric values compromise ingestion integrity.')
        });
      }

      if (freqs.length !== ints.length) {
        findings.push({
          id: 'data.shape.mismatch',
          finding_type: 'OBSERVED',
          category: 'DATA',
          severity: 'ERROR',
          impact: 'BLOCKING',
          description: this._tr(`Desajuste dimensional entre eje espectral (${freqs.length}) e intensidades (${ints.length}).`, `Dimensional mismatch between spectral axis (${freqs.length}) and intensities (${ints.length}).`),
          rationale: this._tr('No puede establecerse correspondencia biunívoca canal-frecuencia.', 'A one-to-one channel-to-frequency mapping cannot be established.')
        });
      }

      if (n < 4) {
        findings.push({
          id: 'data.channels.insufficient',
          finding_type: 'RULE_RESULT',
          category: 'DATA',
          severity: 'ERROR',
          impact: 'BLOCKING',
          description: this._tr(`Número insuficiente de canales válidos (${n} < 4) para evaluación estadística.`, `Insufficient valid channels (${n} < 4) for statistical evaluation.`),
          rationale: this._tr('Los estimadores robustos de dispersión y continuidad requieren una serie espectral mínima.', 'Robust dispersion and continuity estimators require a minimum spectral series.')
        });
      }

      if (nanInfFreqCount > 0) {
        findings.push({
          id: 'data.frequency.non_finite',
          finding_type: 'OBSERVED',
          category: 'DATA',
          severity: 'ERROR',
          impact: 'BLOCKING',
          description: this._tr(`El eje de frecuencias contiene ${nanInfFreqCount} valores NaN o Inf.`, `Frequency axis contains ${nanInfFreqCount} NaN or Inf values.`),
          rationale: this._tr('La escala espectral debe ser finita en todos los canales.', 'The spectral scale must be finite across all channels.')
        });
      }

      if (nanInfIntensityCount > 0) {
        const pct = ints.length > 0 ? (nanInfIntensityCount / ints.length) * 100 : 0;
        const severe = pct > 10.0;
        findings.push({
          id: 'data.intensity.non_finite',
          finding_type: 'OBSERVED',
          category: 'DATA',
          severity: severe ? 'ERROR' : 'WARNING',
          impact: severe ? 'BLOCKING' : 'LOCALIZED',
          description: this._tr(`Se detectaron ${nanInfIntensityCount} muestras NaN/Inf (${pct.toFixed(2)} % de los canales).`, `Detected ${nanInfIntensityCount} NaN/Inf samples (${pct.toFixed(2)} % of channels).`),
          rationale: this._tr('Las muestras no finitas no se eliminan ni interpolan silenciosamente; deben enmascararse explícitamente.', 'Non-finite samples are never silently dropped or interpolated; they must be explicitly masked.'),
          affected_channels: nonFiniteIndices
        });
      }

      return {
        findings,
        nanInfFreqCount,
        nanInfIntensityCount,
        nonFiniteIndices,
        channelCount: n
      };
    }

    /**
     * Validates metadata completeness, units, calibration declarations, coordinates and pointing.
     */
    validateMetadata(metadata) {
      const findings = [];
      const m = metadata || {};

      // 1. OBS_ID
      if (!m.obs_id || String(m.obs_id).trim() === '') {
        findings.push({
          id: 'metadata.obs_id.missing',
          finding_type: 'OBSERVED',
          category: 'METADATA',
          severity: 'ERROR',
          impact: 'BLOCKING',
          description: this._tr('Identificador de observación (OBS_ID) ausente o vacío.', 'Observation identifier (OBS_ID) is missing or empty.'),
          rationale: this._tr('Imprescindible para trazabilidad, archivo y reproducibilidad.', 'Essential for traceability, archiving, and reproducibility.')
        });
      }

      // 2. Instrument / Telescope
      if (!m.telescope || String(m.telescope).trim() === '' || m.telescope === 'UNKNOWN') {
        findings.push({
          id: 'metadata.telescope.unknown',
          finding_type: 'OBSERVED',
          category: 'INSTRUMENT',
          severity: 'WARNING',
          impact: 'DEGRADING',
          description: this._tr('Telescopio / instrumento no declarado (UNKNOWN).', 'Telescope / instrument not declared (UNKNOWN).'),
          rationale: this._tr('Sin identificación del instrumento no es verificable la respuesta de haz, ganancia K/Jy ni apertura.', 'Without instrument identification, beam response, K/Jy gain, and aperture cannot be verified.')
        });
      }

      // 3. Spectral reference frame
      const frame = m.spectral_frame || 'UNKNOWN';
      if (frame === 'UNKNOWN') {
        findings.push({
          id: 'spectral.frame.unknown',
          finding_type: 'OBSERVED',
          category: 'METADATA',
          severity: 'WARNING',
          impact: 'DEGRADING',
          description: this._tr('Marco de referencia espectral no declarado (UNKNOWN). No se puede validar la escala de velocidades.', 'Spectral reference frame not declared (UNKNOWN). Velocity scale cannot be validated.'),
          rationale: this._tr('Sin marco declarado (LSRK, TOPOCENT, BARYCENT, etc.) las conversiones Doppler y el apilado entre épocas son inválidos.', 'Without a declared frame (LSRK, TOPOCENT, BARYCENT, etc.), Doppler conversions and multi-epoch stacking are invalid.')
        });
      }

      // 4. Frequency unit declaration
      const freqUnit = m.freq_unit || 'UNKNOWN';
      if (freqUnit === 'UNKNOWN') {
        findings.push({
          id: 'spectral.unit.unknown',
          finding_type: 'OBSERVED',
          category: 'FREQUENCY',
          severity: 'WARNING',
          impact: 'DEGRADING',
          description: this._tr('Unidad del eje de frecuencia no declarada en el archivo fuente (UNKNOWN).', 'Frequency axis unit not declared in source file (UNKNOWN).'),
          rationale: this._tr('No debe adivinarse silenciosamente si la columna está en Hz, kHz, MHz o GHz.', 'Whether the column is in Hz, kHz, MHz, or GHz must not be silently guessed.')
        });
      }

      // 5. Intensity unit & calibration consistency
      const intUnit = m.intensity_unit || 'UNKNOWN';
      const calStatus = m.calibration_status || 'UNKNOWN';
      if (intUnit === 'UNKNOWN') {
        findings.push({
          id: 'calibration.intensity_unit.unknown',
          finding_type: 'OBSERVED',
          category: 'CALIBRATION',
          severity: 'WARNING',
          impact: 'DEGRADING',
          description: this._tr('Unidad de intensidad no declarada (UNKNOWN).', 'Intensity unit not declared (UNKNOWN).'),
          rationale: this._tr('Sin unidad física explícita (ADU, counts, K, Jy, dBm) no se pueden comparar amplitudes ni inferir temperaturas.', 'Without an explicit physical unit (ADU, counts, K, Jy, dBm), amplitudes cannot be compared or temperatures inferred.')
        });
      }

      if (calStatus === 'UNKNOWN') {
        findings.push({
          id: 'calibration.status.unknown',
          finding_type: 'OBSERVED',
          category: 'CALIBRATION',
          severity: 'WARNING',
          impact: 'DEGRADING',
          description: this._tr('Nivel de calibración no declarado (UNKNOWN).', 'Calibration level not declared (UNKNOWN).'),
          rationale: this._tr('El flujo de análisis requiere conocer si los datos son cuentas crudas, potencia relativa o escala calibrada.', 'The analysis workflow must know whether data are raw counts, relative power, or calibrated scale.')
        });
      } else if (intUnit === 'K' && (calStatus === 'RAW_COUNTS' || calStatus === 'UNCALIBRATED' || calStatus === 'RELATIVE')) {
        findings.push({
          id: 'calibration.kelvin_without_calibration',
          finding_type: 'RULE_RESULT',
          category: 'CALIBRATION',
          severity: 'ERROR',
          impact: 'BLOCKING',
          description: this._tr(`Inconsistencia metrológica: unidad declarada en Kelvin (K) con nivel de calibración ${calStatus}.`, `Metrological inconsistency: unit declared as Kelvin (K) with calibration status ${calStatus}.`),
          rationale: this._tr('Sólo corresponde reportar temperaturas en K si existe calibración radiométrica válida.', 'Reporting temperatures in K is only valid with radiometric calibration.')
        });
      }

      // 6. Time scale
      const timeScale = m.time_scale || 'UNKNOWN';
      if (timeScale === 'UNKNOWN') {
        findings.push({
          id: 'time.scale.unknown',
          finding_type: 'OBSERVED',
          category: 'TIME',
          severity: 'WARNING',
          impact: 'DEGRADING',
          description: this._tr('Escala temporal no declarada (UNKNOWN; no se asume UTC).', 'Time scale not declared (UNKNOWN; UTC is not assumed).'),
          rationale: this._tr('Sin escala explícita (UTC, TAI, GPS o tiempo relativo) las correcciones baricéntricas y efemérides no son evaluables.', 'Without an explicit time scale (UTC, TAI, GPS, or relative), barycentric corrections and ephemerides cannot be evaluated.')
        });
      }

      // 7. Pointing coordinates
      const target = m.target || {};
      const hasEq = Number.isFinite(target.ra_deg) || Number.isFinite(target.dec_deg);
      const hasGal = Number.isFinite(target.glon_deg) || Number.isFinite(target.glat_deg);

      if (!hasEq && !hasGal) {
        findings.push({
          id: 'pointing.coords.unknown',
          finding_type: 'OBSERVED',
          category: 'POINTING',
          severity: 'WARNING',
          impact: 'DEGRADING',
          description: this._tr('Coordenadas celestes de apuntamiento (RA/Dec o l/b) no declaradas (UNKNOWN).', 'Celestial pointing coordinates (RA/Dec or l/b) not declared (UNKNOWN).'),
          rationale: this._tr('Sin coordenadas no es posible asociar la fuente ni verificar la proyección Doppler LSR/baricéntrica.', 'Without coordinates, source association and LSR/barycentric Doppler projection cannot be verified.')
        });
      } else {
        if (Number.isFinite(target.ra_deg) && (target.ra_deg < 0.0 || target.ra_deg >= 360.0)) {
          findings.push({
            id: 'pointing.ra.out_of_bounds',
            finding_type: 'RULE_RESULT',
            category: 'POINTING',
            severity: 'ERROR',
            impact: 'BLOCKING',
            description: this._tr(`Ascensión Recta fuera de dominio: RA = ${target.ra_deg}° (rango válido [0°, 360°)).`, `Right Ascension out of bounds: RA = ${target.ra_deg}° (valid range [0°, 360°)).`),
            rationale: this._tr('Coordenada ecuatorial incompatible con ICRS/J2000.', 'Equatorial coordinate incompatible with ICRS/J2000.')
          });
        }
        if (Number.isFinite(target.dec_deg) && (target.dec_deg < -90.0 || target.dec_deg > 90.0)) {
          findings.push({
            id: 'pointing.dec.out_of_bounds',
            finding_type: 'RULE_RESULT',
            category: 'POINTING',
            severity: 'ERROR',
            impact: 'BLOCKING',
            description: this._tr(`Declinación fuera de dominio: Dec = ${target.dec_deg}° (rango válido [-90°, +90°]).`, `Declination out of bounds: Dec = ${target.dec_deg}° (valid range [-90°, +90°]).`),
            rationale: this._tr('Coordenada ecuatorial físicamente imposible.', 'Physically impossible equatorial coordinate.')
          });
        }
      }

      // 8. Horizon elevation
      if (m.elevation_deg === undefined || m.elevation_deg === null || !Number.isFinite(m.elevation_deg)) {
        findings.push({
          id: 'pointing.elevation.unknown',
          finding_type: 'OBSERVED',
          category: 'POINTING',
          severity: 'INFO',
          impact: 'INFORMATIONAL',
          description: this._tr('Elevación local sobre el horizonte no declarada (UNKNOWN).', 'Local elevation above horizon not declared (UNKNOWN).'),
          rationale: this._tr('No puede evaluarse contaminación por spillover terrestre u opacidad atmosférica.', 'Ground spillover contamination or atmospheric opacity cannot be evaluated.')
        });
      } else if (m.elevation_deg < 0.0) {
        findings.push({
          id: 'pointing.elevation.below_horizon',
          finding_type: 'RULE_RESULT',
          category: 'POINTING',
          severity: 'ERROR',
          impact: 'BLOCKING',
          description: this._tr(`Elevación por debajo del horizonte local: ${m.elevation_deg.toFixed(1)}° (< 0°).`, `Elevation below local horizon: ${m.elevation_deg.toFixed(1)}° (< 0°).`),
          rationale: this._tr('El haz apunta al terreno; la observación carece de validez astronómica.', 'The beam points at the ground; the observation has no astronomical validity.')
        });
      } else if (m.elevation_deg < CONSTANTS.LOW_ELEVATION_DEG) {
        findings.push({
          id: 'pointing.elevation.low_altitude',
          finding_type: 'RULE_RESULT',
          category: 'POINTING',
          severity: 'WARNING',
          impact: 'DEGRADING',
          description: this._tr(`Elevación baja sobre el horizonte: ${m.elevation_deg.toFixed(1)}° (< ${CONSTANTS.LOW_ELEVATION_DEG}°).`, `Low elevation above horizon: ${m.elevation_deg.toFixed(1)}° (< ${CONSTANTS.LOW_ELEVATION_DEG}°).`),
          rationale: this._tr('Aumenta la opacidad troposférica, la refracción y el ruido térmico por spillover del terreno.', 'Increases tropospheric opacity, refraction, and thermal ground spillover noise.')
        });
      }

      // 9. Integration time
      if (m.integration_time_s === undefined || m.integration_time_s === null || !Number.isFinite(m.integration_time_s)) {
        findings.push({
          id: 'time.integration.unknown',
          finding_type: 'OBSERVED',
          category: 'TIME',
          severity: 'INFO',
          impact: 'INFORMATIONAL',
          description: this._tr('Tiempo de integración por muestra no declarado (UNKNOWN).', 'Per-sample integration time not declared (UNKNOWN).'),
          rationale: this._tr('Necesario para contraste con la ecuación radiométrica y detección de pérdidas.', 'Required for radiometer equation cross-checks and dropout detection.')
        });
      } else if (m.integration_time_s <= 0.0) {
        findings.push({
          id: 'time.integration.non_positive',
          finding_type: 'RULE_RESULT',
          category: 'TIME',
          severity: 'ERROR',
          impact: 'BLOCKING',
          description: this._tr(`Tiempo de integración no positivo: ${m.integration_time_s} s.`, `Non-positive integration time: ${m.integration_time_s} s.`),
          rationale: this._tr('Viola la definición física de exposición radiométrica.', 'Violates the physical definition of radiometric exposure.')
        });
      }

      return findings;
    }

    /**
     * Validates temporal sequence (monotonicity, duplicates, sample interval distribution, gaps).
     */
    validateTimeSequence(timesMjd) {
      const findings = [];
      if (!timesMjd || timesMjd.length < 2) {
        return {
          findings,
          evaluable: false,
          count: timesMjd ? timesMjd.length : 0,
          dtsSec: [],
          medianDtSec: NaN,
          madDtSec: NaN,
          minDtSec: NaN,
          maxDtSec: NaN,
          backwardIndices: [],
          duplicateIndices: [],
          gapIndices: []
        };
      }

      const dtsSec = [];
      const backwardIndices = [];
      const duplicateIndices = [];

      for (let i = 0; i < timesMjd.length - 1; i++) {
        const dtSec = (timesMjd[i + 1] - timesMjd[i]) * 86400.0;
        dtsSec.push(dtSec);
        if (dtSec < 0.0) backwardIndices.push(i + 1);
        else if (dtSec === 0.0) duplicateIndices.push(i + 1);
      }

      const positiveDts = dtsSec.filter((d) => Number.isFinite(d) && d > 0);
      const medianDtSec = positiveDts.length > 0 ? medianOf(positiveDts) : NaN;
      const madDtSec = positiveDts.length > 0 ? madOf(positiveDts, medianDtSec) : NaN;
      const minDtSec = dtsSec.length > 0 ? Math.min(...dtsSec) : NaN;
      const maxDtSec = dtsSec.length > 0 ? Math.max(...dtsSec) : NaN;

      if (backwardIndices.length > 0) {
        findings.push({
          id: 'time.monotonicity.backward',
          finding_type: 'OBSERVED',
          category: 'TIME',
          severity: 'ERROR',
          impact: 'BLOCKING',
          description: this._tr(`Se detectaron ${backwardIndices.length} saltos temporales retrógrados (Δt < 0) en los índices [${backwardIndices.join(', ')}].`, `Detected ${backwardIndices.length} backward time jumps (Δt < 0) at indices [${backwardIndices.join(', ')}].`),
          rationale: this._tr('Las marcas temporales deben ser estrictamente crecientes; un retroceso indica corrupción de reloj o mezcla de escaneos.', 'Timestamps must be strictly increasing; backward steps indicate clock corruption or mixed scans.'),
          affected_integrations: backwardIndices
        });
      }

      if (duplicateIndices.length > 0) {
        findings.push({
          id: 'time.monotonicity.duplicate',
          finding_type: 'OBSERVED',
          category: 'TIME',
          severity: 'ERROR',
          impact: 'BLOCKING',
          description: this._tr(`Se detectaron ${duplicateIndices.length} marcas temporales duplicadas consecutivas (Δt = 0).`, `Detected ${duplicateIndices.length} consecutive duplicate timestamps (Δt = 0).`),
          rationale: this._tr('Impide establecer el orden causal y la duración efectiva de cada integración.', 'Prevents establishing causal ordering and effective integration duration.'),
          affected_integrations: duplicateIndices
        });
      }

      const gapIndices = [];
      if (Number.isFinite(medianDtSec) && medianDtSec > 0) {
        for (let i = 0; i < dtsSec.length; i++) {
          if (dtsSec[i] > 1.5 * medianDtSec) {
            gapIndices.push(i);
          }
        }
        if (gapIndices.length > 0) {
          const maxGap = Math.max(...gapIndices.map((idx) => dtsSec[idx]));
          findings.push({
            id: 'time.gaps.dropped_integrations',
            finding_type: 'RULE_RESULT',
            category: 'TIME',
            severity: 'WARNING',
            impact: 'LOCALIZED',
            description: this._tr(`Se detectaron ${gapIndices.length} huecos temporales > 1.5 × Δt_mediano (máximo ${maxGap.toFixed(2)} s frente a mediana ${medianDtSec.toFixed(2)} s).`, `Detected ${gapIndices.length} temporal gaps > 1.5 × median Δt (max ${maxGap.toFixed(2)} s vs. median ${medianDtSec.toFixed(2)} s).`),
            rationale: this._tr('Las integraciones separadas por un hueco no deben tratarse como adyacentes en análisis continuos.', 'Integrations separated by a gap must not be treated as adjacent in continuous analyses.'),
            affected_integrations: gapIndices
          });
        }
      }

      return {
        findings,
        evaluable: true,
        count: timesMjd.length,
        dtsSec,
        medianDtSec,
        madDtSec,
        minDtSec,
        maxDtSec,
        backwardIndices,
        duplicateIndices,
        gapIndices
      };
    }

    /**
     * Validates spectral grid spacing, monotonicity and channel duplicates.
     */
    validateSpectralGrid(freqsHz) {
      const findings = [];
      if (!freqsHz || freqsHz.length < 2) {
        return {
          findings,
          evaluable: false,
          medianDfHz: NaN,
          stepAnomalies: [],
          duplicateIndices: [],
          reversals: []
        };
      }

      const diffs = [];
      const duplicateIndices = [];
      const reversals = [];

      for (let i = 0; i < freqsHz.length - 1; i++) {
        const df = freqsHz[i + 1] - freqsHz[i];
        diffs.push(df);
        if (df === 0.0) duplicateIndices.push(i);
      }

      const nonZero = diffs.filter((d) => Number.isFinite(d) && d !== 0);
      const medianDfHz = nonZero.length > 0 ? medianOf(nonZero) : NaN;
      const expectedSign = medianDfHz >= 0 ? 1 : -1;

      for (let i = 0; i < diffs.length; i++) {
        if (diffs[i] !== 0 && Math.sign(diffs[i]) !== expectedSign) {
          reversals.push(i);
        }
      }

      if (duplicateIndices.length > 0) {
        findings.push({
          id: 'spectral.grid.duplicate_channels',
          finding_type: 'OBSERVED',
          category: 'FREQUENCY',
          severity: 'ERROR',
          impact: 'BLOCKING',
          description: this._tr(`Se detectaron ${duplicateIndices.length} canales de frecuencia duplicados (Δν = 0 Hz).`, `Detected ${duplicateIndices.length} duplicate frequency channels (Δν = 0 Hz).`),
          rationale: this._tr('Rompe la monotonicidad del eje espectral.', 'Breaks spectral axis monotonicity.'),
          affected_channels: duplicateIndices
        });
      }

      if (reversals.length > 0) {
        findings.push({
          id: 'spectral.grid.non_monotonic',
          finding_type: 'OBSERVED',
          category: 'FREQUENCY',
          severity: 'ERROR',
          impact: 'BLOCKING',
          description: this._tr(`El eje de frecuencias cambia de sentido en ${reversals.length} transiciones.`, `Frequency axis reverses direction at ${reversals.length} transitions.`),
          rationale: this._tr('Una grilla espectral válida debe ser estrictamente creciente o estrictamente decreciente.', 'A valid spectral grid must be strictly increasing or strictly decreasing.'),
          affected_channels: reversals
        });
      }

      const tol = Number.isFinite(medianDfHz) ? Math.max(1e-6, Math.abs(medianDfHz) * 1e-4) : 1e-6;
      const stepAnomalies = [];
      for (let i = 0; i < diffs.length; i++) {
        if (Number.isFinite(diffs[i]) && Math.abs(diffs[i] - medianDfHz) > tol) {
          stepAnomalies.push(i);
        }
      }

      if (stepAnomalies.length > 0) {
        findings.push({
          id: 'spectral.grid.non_uniform',
          finding_type: 'RULE_RESULT',
          category: 'FREQUENCY',
          severity: 'WARNING',
          impact: 'LOCALIZED',
          description: this._tr(`Grilla espectral no uniforme: ${stepAnomalies.length} pasos difieren del espaciado mediano (${(medianDfHz / 1e3).toFixed(3)} kHz).`, `Non-uniform spectral grid: ${stepAnomalies.length} steps deviate from median spacing (${(medianDfHz / 1e3).toFixed(3)} kHz).`),
          rationale: this._tr('Los algoritmos de correlación, remuestreo y ajuste espectral asumen canales equidistantes.', 'Correlation, resampling, and spectral fitting algorithms assume equidistant channels.'),
          affected_channels: stepAnomalies
        });
      }

      return {
        findings,
        evaluable: true,
        medianDfHz,
        stepAnomalies,
        duplicateIndices,
        reversals
      };
    }

    /**
     * Detects hardware anomalies (dead channels, ADC clipping) and narrowband RFI
     * via local rolling-median baseline residuals + normalized MAD.
     *
     * Using local baseline residuals prevents broad astronomical spectral lines
     * (e.g., Galactic or extragalactic H I 21 cm emission) from being falsely flagged
     * as narrowband interference.
     */
    analyzeRFIAndQuality(intensities, freqsHz, sigmaThreshold = 4.0, metadata = {}) {
      const n = Math.min(intensities.length, freqsHz.length);
      const findings = [];
      const unitLabel = metadata && metadata.intensity_unit && metadata.intensity_unit !== 'UNKNOWN'
        ? metadata.intensity_unit
        : (this.lang === 'en' ? 'a.u.' : 'u.a.');

      if (n < 8) {
        return {
          findings,
          flaggedIndices: [],
          deadChannels: [],
          satChannels: [],
          baseline: new Float64Array(n),
          thresholdCurve: new Float64Array(n),
          globalMedian: NaN,
          robustSigma: NaN,
          kurtosis: NaN,
          rfiPercentage: 0,
          usableChannelCount: 0,
          unitLabel
        };
      }

      // 1. Identify finite, dead and saturated channels first
      const deadChannels = [];
      const finiteValues = [];
      const finiteMask = new Uint8Array(n);

      for (let i = 0; i < n; i++) {
        const v = intensities[i];
        if (Number.isFinite(v)) {
          finiteMask[i] = 1;
          if (v === 0.0) {
            deadChannels.push(i);
          } else {
            finiteValues.push(v);
          }
        }
      }

      const globalMedian = medianOf(finiteValues);
      const maxVal = finiteValues.length > 0 ? Math.max(...finiteValues) : NaN;

      // Detect flat ADC clipping plateaus at or within 1e-4 relative of maximum
      // requiring at least 3 consecutive identical/clamped channels well above median.
      const satChannels = [];
      const satMask = new Uint8Array(n);
      if (Number.isFinite(maxVal) && Number.isFinite(globalMedian)) {
        const globalMad = madOf(finiteValues, globalMedian);
        const globalSigma = Math.max(1e-9, CONSTANTS.NORMAL_MAD_FACTOR * globalMad);
        const clipEps = Math.max(1e-6, Math.abs(maxVal) * 1e-4);

        let runStart = -1;
        for (let i = 0; i <= n; i++) {
          const atCeiling = i < n &&
            finiteMask[i] === 1 &&
            intensities[i] > globalMedian + 3.0 * globalSigma &&
            Math.abs(intensities[i] - maxVal) <= clipEps;

          if (atCeiling && runStart === -1) {
            runStart = i;
          } else if (!atCeiling && runStart !== -1) {
            const runLen = i - runStart;
            if (runLen >= 3) {
              for (let k = runStart; k < i; k++) {
                satChannels.push(k);
                satMask[k] = 1;
              }
            }
            runStart = -1;
          }
        }
      }

      // 2. Local rolling-median baseline on finite non-dead channels
      const validForBaseline = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        if (finiteMask[i] === 1 && intensities[i] !== 0.0) {
          validForBaseline[i] = 1;
        }
      }

      const windowSize = Math.min(
        CONSTANTS.DEFAULT_LOCAL_WINDOW,
        Math.max(7, (Math.floor(n / 12) | 1))
      );
      const baseline = computeRollingMedian(intensities, validForBaseline, windowSize);

      // 3. High-frequency residuals and robust noise dispersion (MAD)
      const residuals = new Float64Array(n);
      const cleanResiduals = [];
      for (let i = 0; i < n; i++) {
        if (validForBaseline[i] === 1 && Number.isFinite(baseline[i])) {
          const r = intensities[i] - baseline[i];
          residuals[i] = r;
          if (satMask[i] === 0) cleanResiduals.push(r);
        } else {
          residuals[i] = NaN;
        }
      }

      const resMed = medianOf(cleanResiduals);
      const resMad = madOf(cleanResiduals, resMed);
      const robustSigma = Math.max(1e-6, CONSTANTS.NORMAL_MAD_FACTOR * resMad);

      const thresholdCurve = new Float64Array(n);
      const flaggedIndices = [];
      const deadMask = new Uint8Array(n);
      deadChannels.forEach((idx) => { deadMask[idx] = 1; });

      for (let i = 0; i < n; i++) {
        const thr = baseline[i] + sigmaThreshold * robustSigma;
        thresholdCurve[i] = thr;
        if (
          validForBaseline[i] === 1 &&
          satMask[i] === 0 &&
          Number.isFinite(thr) &&
          (intensities[i] - baseline[i]) > sigmaThreshold * robustSigma
        ) {
          flaggedIndices.push(i);
        }
      }

      // 4. Excess Kurtosis of high-frequency residuals (immune to smooth astronomical lines,
      //    sensitive to narrowband spikes, pulses and clipping discontinuities)
      let kurtValues = cleanResiduals;
      if (satChannels.length > 0) {
        // Include residuals across whole finite non-dead spectrum when clipping is present
        kurtValues = [];
        for (let i = 0; i < n; i++) {
          if (validForBaseline[i] === 1 && Number.isFinite(residuals[i])) {
            kurtValues.push(residuals[i]);
          }
        }
      }

      let kurtosis = 0.0;
      if (kurtValues.length >= 4) {
        let mean = 0.0;
        for (let i = 0; i < kurtValues.length; i++) mean += kurtValues[i];
        mean /= kurtValues.length;

        let m2 = 0.0;
        let m4 = 0.0;
        for (let i = 0; i < kurtValues.length; i++) {
          const d = kurtValues[i] - mean;
          const d2 = d * d;
          m2 += d2;
          m4 += d2 * d2;
        }
        m2 /= kurtValues.length;
        m4 /= kurtValues.length;
        kurtosis = m2 > 1e-18 ? (m4 / (m2 * m2)) - 3.0 : 0.0;
      }

      // 5. Generate typed findings (OBSERVED / DERIVED / RULE_RESULT)
      if (deadChannels.length > 0) {
        const pctDead = (deadChannels.length / n) * 100.0;
        findings.push({
          id: 'instrument.dead_channels',
          finding_type: 'OBSERVED',
          category: 'INSTRUMENT',
          severity: pctDead > 15.0 ? 'ERROR' : 'WARNING',
          impact: pctDead > 15.0 ? 'BLOCKING' : 'LOCALIZED',
          description: this._tr(`Se detectaron ${deadChannels.length} canales muertos (${pctDead.toFixed(1)} %; amplitud exactamente nula).`, `Detected ${deadChannels.length} dead channels (${pctDead.toFixed(1)} %; exactly zero amplitude).`),
          rationale: this._tr('Los canales sin señal o desconectados en bordes de banda deben enmascararse antes de integrar o ajustar línea base.', 'Zero-signal or disconnected band-edge channels must be masked before integration or baseline fitting.'),
          affected_channels: deadChannels
        });
      }

      if (satChannels.length > 0) {
        const fStart = formatFreqMHz(freqsHz[satChannels[0]]);
        const fEnd = formatFreqMHz(freqsHz[satChannels[satChannels.length - 1]]);
        findings.push({
          id: 'instrument.adc_saturation',
          finding_type: 'OBSERVED',
          category: 'SATURATION',
          severity: 'ERROR',
          impact: 'BLOCKING',
          description: this._tr(`Recorte plano (clipping de ADC) en ${satChannels.length} canales contiguos (${fStart} – ${fEnd}, nivel techo ${maxVal.toFixed(2)} ${unitLabel}).`, `Flat clipping (ADC saturation) across ${satChannels.length} contiguous channels (${fStart} – ${fEnd}, ceiling ${maxVal.toFixed(2)} ${unitLabel}).`),
          rationale: this._tr('La saturación del conversor A/D introduce intermodulación no lineal que invalida la calibración de potencia de la banda.', 'A/D converter saturation introduces nonlinear intermodulation that invalidates band power calibration.'),
          affected_channels: satChannels
        });
      }

      const rfiPercentage = (flaggedIndices.length / n) * 100.0;
      if (flaggedIndices.length > 0) {
        const severe = rfiPercentage > 15.0;
        findings.push({
          id: 'rfi.narrowband.detected',
          finding_type: 'RULE_RESULT',
          category: 'RFI',
          severity: severe ? 'ERROR' : 'WARNING',
          impact: severe ? 'BLOCKING' : 'LOCALIZED',
          description: this._tr(`Se marcaron ${flaggedIndices.length} canales (${rfiPercentage.toFixed(1)} %) por encima de línea base local + ${sigmaThreshold.toFixed(1)}σ_rob (σ_rob = ${robustSigma.toFixed(3)} ${unitLabel}).`, `Flagged ${flaggedIndices.length} channels (${rfiPercentage.toFixed(1)} %) above local baseline + ${sigmaThreshold.toFixed(1)}σ_rob (σ_rob = ${robustSigma.toFixed(3)} ${unitLabel}).`),
          rationale: this._tr('Excesos locales angostos respecto de la mediana móvil indican portadoras estrechas o impulsos candidatos a RFI.', 'Narrow local excesses above the rolling median indicate narrowband carriers or RFI candidate spikes.'),
          affected_channels: flaggedIndices
        });
      }

      if (kurtosis > 4.0) {
        findings.push({
          id: 'rfi.residual_kurtosis.elevated',
          finding_type: 'DERIVED',
          category: 'RFI',
          severity: 'WARNING',
          impact: 'DEGRADING',
          description: this._tr(`Exceso de curtosis en residuos espectrales elevado: K = ${kurtosis.toFixed(2)} (> 4.0).`, `Elevated spectral residual excess kurtosis: K = ${kurtosis.toFixed(2)} (> 4.0).`),
          rationale: this._tr('Los residuos se desvían significativamente de una distribución térmica gaussiana (K ≈ 0), consistente con picos impulsivos o recorte.', 'Residuals deviate significantly from Gaussian thermal noise (K ≈ 0), consistent with impulsive spikes or clipping.')
        });
      }

      const flaggedSet = new Set(flaggedIndices);
      let usableChannelCount = 0;
      for (let i = 0; i < n; i++) {
        if (finiteMask[i] === 1 && deadMask[i] === 0 && satMask[i] === 0 && !flaggedSet.has(i)) {
          usableChannelCount++;
        }
      }

      return {
        findings,
        flaggedIndices,
        deadChannels,
        satChannels,
        baseline,
        thresholdCurve,
        residuals,
        globalMedian,
        robustSigma,
        kurtosis,
        rfiPercentage,
        usableChannelCount,
        usablePercentage: (usableChannelCount / n) * 100.0,
        localWindowChannels: windowSize,
        unitLabel
      };
    }

    /**
     * Evaluates per-layer statuses and overall scientific readiness
     * using explicit ROV states (never an arbitrary percentage score).
     */
    evaluateLayersAndReadiness(obs, allFindings, integrity, timeReport, gridReport, qualityReport) {
      const m = obs.metadata || {};

      const statusFor = (categories, unknownCheck, evaluable = true) => {
        if (!evaluable) return 'NOT EVALUABLE';
        const rel = allFindings.filter((f) => categories.includes(f.category));
        if (rel.some((f) => f.severity === 'ERROR' && f.impact === 'BLOCKING')) return 'FAIL';
        if (rel.some((f) => f.severity === 'ERROR')) return 'PARTIALLY USABLE';
        if (unknownCheck && unknownCheck()) return 'UNKNOWN';
        if (rel.some((f) => f.impact === 'LOCALIZED')) return 'PARTIALLY USABLE';
        if (rel.some((f) => f.severity === 'WARNING')) return 'PASS WITH WARNINGS';
        return 'PASS';
      };

      const layers = [
        {
          key: 'FILE',
          label: this._tr('Validez de archivo', 'File validity'),
          status: statusFor(['FILE'])
        },
        {
          key: 'DATA',
          label: this._tr('Integridad de datos', 'Data integrity'),
          status: statusFor(['DATA'])
        },
        {
          key: 'METADATA',
          label: this._tr('Metadatos y apuntamiento', 'Metadata & pointing'),
          status: statusFor(
            ['METADATA', 'POINTING'],
            () => (m.spectral_frame || 'UNKNOWN') === 'UNKNOWN' ||
              (!Number.isFinite(m.target?.ra_deg) && !Number.isFinite(m.target?.glon_deg))
          )
        },
        {
          key: 'INSTRUMENT',
          label: this._tr('Consistencia instrumental', 'Instrument consistency'),
          status: statusFor(
            ['INSTRUMENT', 'SATURATION'],
            () => !m.telescope || m.telescope === 'UNKNOWN'
          )
        },
        {
          key: 'TIME',
          label: this._tr('Consistencia temporal', 'Time consistency'),
          status: statusFor(
            ['TIME'],
            () => (m.time_scale || 'UNKNOWN') === 'UNKNOWN',
            timeReport.evaluable || (m.time_scale || 'UNKNOWN') === 'UNKNOWN' || m.integration_time_s !== undefined
          )
        },
        {
          key: 'SPECTRAL',
          label: this._tr('Consistencia espectral', 'Spectral consistency'),
          status: statusFor(
            ['FREQUENCY'],
            () => (m.freq_unit || 'UNKNOWN') === 'UNKNOWN',
            gridReport.evaluable
          )
        },
        {
          key: 'CALIBRATION',
          label: this._tr('Calibración y unidades', 'Calibration & units'),
          status: statusFor(
            ['CALIBRATION'],
            () => (m.calibration_status || 'UNKNOWN') === 'UNKNOWN' || (m.intensity_unit || 'UNKNOWN') === 'UNKNOWN'
          )
        },
        {
          key: 'RFI',
          label: this._tr('Calidad / RFI estrecha', 'Quality / narrowband RFI'),
          status: statusFor(['RFI'], null, integrity.channelCount >= 8)
        }
      ];

      const errorCount = allFindings.filter((f) => f.severity === 'ERROR').length;
      const warningCount = allFindings.filter((f) => f.severity === 'WARNING').length;
      const infoCount = allFindings.filter((f) => f.severity === 'INFO').length;
      const blockingCount = allFindings.filter((f) => f.impact === 'BLOCKING').length;
      const localizedCount = allFindings.filter((f) => f.impact === 'LOCALIZED').length;
      const unknownLayerCount = layers.filter((l) => l.status === 'UNKNOWN').length;

      let overallState = 'PASS';
      let summary = this._tr('Todas las capas evaluables superaron los controles del perfil sin anomalías.', 'All evaluable layers passed profile checks without anomalies.');

      if (integrity.channelCount < 4) {
        overallState = 'NOT EVALUABLE';
        summary = this._tr('No existen suficientes muestras válidas para evaluar científicamente la observación.', 'Not enough valid samples to scientifically evaluate the observation.');
      } else if (blockingCount > 0) {
        overallState = 'FAIL';
        summary = this._tr(`Se detectaron ${blockingCount} hallazgo(s) bloqueante(s). No utilizar para análisis científico sin resolver el origen.`, `Detected ${blockingCount} blocking finding(s). Do not use for scientific analysis without resolving the root cause.`);
      } else if (localizedCount > 0 && qualityReport.usablePercentage >= 50.0) {
        overallState = 'PARTIALLY USABLE';
        summary = this._tr(`Existen anomalías localizadas (${localizedCount}); ${qualityReport.usableChannelCount} de ${integrity.channelCount} canales (${qualityReport.usablePercentage.toFixed(1)} %) permanecen utilizables aplicando máscara.`, `Localized anomalies present (${localizedCount}); ${qualityReport.usableChannelCount} of ${integrity.channelCount} channels (${qualityReport.usablePercentage.toFixed(1)} %) remain usable with masking.`);
      } else if (warningCount > 0 || unknownLayerCount > 0) {
        overallState = 'PASS WITH WARNINGS';
        summary = unknownLayerCount > 0
          ? this._tr(`Sin errores bloqueantes, pero ${unknownLayerCount} capa(s) presentan metadatos UNKNOWN que restringen el alcance científico.`, `No blocking errors, but ${unknownLayerCount} layer(s) contain UNKNOWN metadata restricting scientific scope.`)
          : this._tr(`Sin errores bloqueantes; revisar ${warningCount} advertencia(s) antes de la reducción.`, `No blocking errors; review ${warningCount} warning(s) before reduction.`);
      }

      return {
        overallState,
        summary,
        layers,
        errorCount,
        warningCount,
        infoCount,
        blockingCount,
        localizedCount,
        unknownLayerCount
      };
    }
  }

  window.ROVEngine = ROVEngine;
})(window);
