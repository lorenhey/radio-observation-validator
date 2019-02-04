/**
 * Radio Observation Validator (ROV) - Core Quality & Metrology Engine
 */

(function (window) {
  'use strict';

  const CONSTANTS = {
    HI_REST_FREQ_HZ: 1420405751.768,   // Neutral hydrogen 21 cm line (Hz)
    C_KMS: 299792.458,                  // Speed of light (km/s)
    NORMAL_MAD_FACTOR: 1.4826           // Factor relating MAD to standard deviation for normal dist
  };

  class ROVEngine {
    constructor() {
      this.constants = CONSTANTS;
      this.audioCtx = null;
      this.activeAudioNodes = [];
      this.isAudioRunning = false;
    }

    /**
     * Validates observation metadata (WCS coordinates, instrument, time, pointing).
     */
    validateMetadata(metadata) {
      const findings = [];
      const m = metadata || {};

      // 1. Mandatory Identifier
      if (!m.obs_id || m.obs_id.trim() === '') {
        findings.push({
          id: 'metadata.id.missing',
          category: 'METADATA',
          severity: 'ERROR',
          impact: 'BLOCKING',
          description: 'Identificador de observación (OBS_ID) ausente o vacío.',
          rationale: 'Imprescindible para trazabilidad y reproducibilidad científica.'
        });
      }

      // 2. Telescope / Instrument
      if (!m.telescope || m.telescope.trim() === '') {
        findings.push({
          id: 'metadata.instrument.missing',
          category: 'INSTRUMENT',
          severity: 'WARNING',
          impact: 'INFORMATIONAL',
          description: 'Nombre de telescopio o instrumento no especificado.',
          rationale: 'Dificulta la calibración de haz, ganancia en K/Jy y eficiencias de apertura.'
        });
      }

      // 3. Pointing Coordinates (RA & Dec)
      const target = m.target || {};
      if (target.ra_deg === undefined && target.glon_deg === undefined) {
        findings.push({
          id: 'pointing.coords.missing',
          category: 'POINTING',
          severity: 'WARNING',
          impact: 'LOCALIZED',
          description: 'Coordenadas celestes de apuntamiento (RA/Dec o l/b) no especificadas.',
          rationale: 'Impide determinar la proyección astrométrica y la corrección Doppler LSR.'
        });
      } else {
        // Validate bounds
        if (target.ra_deg !== undefined) {
          if (target.ra_deg < 0.0 || target.ra_deg >= 360.0) {
            findings.push({
              id: 'pointing.ra.out_of_bounds',
              category: 'POINTING',
              severity: 'ERROR',
              impact: 'BLOCKING',
              description: `Ascensión Recta fuera de rango: ${target.ra_deg}° (debe estar en [0, 360)).`,
              rationale: 'Coordenada astronómica no conforme con el sistema ICRS/J2000.'
            });
          }
        }
        if (target.dec_deg !== undefined) {
          if (target.dec_deg < -90.0 || target.dec_deg > 90.0) {
            findings.push({
              id: 'pointing.dec.out_of_bounds',
              category: 'POINTING',
              severity: 'ERROR',
              impact: 'BLOCKING',
              description: `Declinación fuera de rango: ${target.dec_deg}° (debe estar en [-90, +90]).`,
              rationale: 'Coordenada astronómica no conforme.'
            });
          }
        }
      }

      // 4. Horizon Elevation Check
      if (m.elevation_deg !== undefined) {
        if (m.elevation_deg < 0.0) {
          findings.push({
            id: 'pointing.elevation.below_horizon',
            category: 'POINTING',
            severity: 'ERROR',
            impact: 'BLOCKING',
            description: `Telescopio apuntando debajo del horizonte local: Elevación = ${m.elevation_deg.toFixed(1)}°.`,
            rationale: 'La observación apunta al suelo; datos enteramente contaminados por emisión térmica terrestre.'
          });
        } else if (m.elevation_deg < 12.0) {
          findings.push({
            id: 'pointing.elevation.low_altitude',
            category: 'POINTING',
            severity: 'WARNING',
            impact: 'LOCALIZED',
            description: `Baja elevación de observación: ${m.elevation_deg.toFixed(1)}° (< 12°).`,
            rationale: 'Elevada opacidad troposférica, refracción anómala y fuerte spillover del terreno.'
          });
        }
      }

      // 5. Exposure / Integration Time
      if (m.integration_time_s !== undefined && m.integration_time_s <= 0.0) {
        findings.push({
          id: 'time.exposure.invalid',
          category: 'TIME',
          severity: 'ERROR',
          impact: 'BLOCKING',
          description: `Tiempo de integración no positivo: ${m.integration_time_s} s.`,
          rationale: 'Viola la física fundamental de integración radiométrica.'
        });
      }

      return findings;
    }

    /**
     * Validates temporal array (monotonicity, duplicate timestamps, gaps).
     */
    validateTimeSequence(timesMjd) {
      const findings = [];
      if (!timesMjd || timesMjd.length < 2) return findings;

      const diffs = [];
      const backwardIndices = [];
      const duplicateIndices = [];

      for (let i = 0; i < timesMjd.length - 1; i++) {
        const dt = timesMjd[i + 1] - timesMjd[i];
        diffs.push(dt);
        if (dt < 0.0) backwardIndices.push(i + 1);
        else if (dt === 0.0) duplicateIndices.push(i + 1);
      }

      if (backwardIndices.length > 0) {
        findings.push({
          id: 'time.monotonicity.backward',
          category: 'TIME',
          severity: 'ERROR',
          impact: 'BLOCKING',
          description: `Detectados ${backwardIndices.length} saltos temporales retrógrados (tiempos decrecientes).`,
          rationale: 'Indica corrupción de marcas temporales o superposición errónea de escaneos.',
          affected_integrations: backwardIndices
        });
      }

      if (duplicateIndices.length > 0) {
        findings.push({
          id: 'time.monotonicity.duplicate',
          category: 'TIME',
          severity: 'ERROR',
          impact: 'BLOCKING',
          description: `Detectados ${duplicateIndices.length} timestamps duplicados consecutivos.`,
          rationale: 'Impide determinar la secuencia causal y duración de integraciones.',
          affected_integrations: duplicateIndices
        });
      }

      // Check for large gaps > 1.8 * median dt
      diffs.sort((a, b) => a - b);
      const medianDt = diffs[Math.floor(diffs.length / 2)];
      if (medianDt > 0) {
        const gapIndices = [];
        for (let i = 0; i < timesMjd.length - 1; i++) {
          const dt = timesMjd[i + 1] - timesMjd[i];
          if (dt > 1.8 * medianDt) gapIndices.push(i);
        }
        if (gapIndices.length > 0) {
          findings.push({
            id: 'time.gaps.detected',
            category: 'TIME',
            severity: 'WARNING',
            impact: 'LOCALIZED',
            description: `Detectados ${gapIndices.length} huecos o pérdidas de paquetes temporales (> 1.8 × Δt_mediano).`,
            rationale: 'Posible dropout de red o detención momentánea del receptor.',
            affected_integrations: gapIndices
          });
        }
      }

      return findings;
    }

    /**
     * Validates spectral frequency grid (uniformity, duplicate channels, ordering).
     */
    validateSpectralGrid(freqsHz) {
      const findings = [];
      if (!freqsHz || freqsHz.length < 2) return findings;

      const diffs = [];
      let duplicateCount = 0;
      let nonUniformCount = 0;

      for (let i = 0; i < freqsHz.length - 1; i++) {
        const df = freqsHz[i + 1] - freqsHz[i];
        diffs.push(df);
        if (df === 0.0) duplicateCount++;
      }

      const sortedDiffs = [...diffs].sort((a, b) => a - b);
      const medianDf = sortedDiffs[Math.floor(sortedDiffs.length / 2)];

      if (duplicateCount > 0) {
        findings.push({
          id: 'spectral.grid.duplicate_channels',
          category: 'FREQUENCY',
          severity: 'ERROR',
          impact: 'BLOCKING',
          description: `Detectados ${duplicateCount} canales de frecuencia duplicados consecutivamente.`,
          rationale: 'Rompe la monotonicidad y el mapeo de transformada de Fourier inversa.',
          affected_channels: []
        });
      }

      // Check uniformity
      const tol = Math.abs(medianDf) * 1e-4;
      const stepAnomalies = [];
      for (let i = 0; i < diffs.length; i++) {
        if (Math.abs(diffs[i] - medianDf) > tol) {
          stepAnomalies.push(i);
        }
      }

      if (stepAnomalies.length > 0) {
        findings.push({
          id: 'spectral.grid.non_uniform',
          category: 'FREQUENCY',
          severity: 'WARNING',
          impact: 'LOCALIZED',
          description: `La malla espectral no es uniforme. ${stepAnomalies.length} pasos difieren del espaciado medio (${(medianDf / 1e3).toFixed(2)} kHz).`,
          rationale: 'Muchos algoritmos de correlación y síntesis asumen canales estrictamente equidistantes.',
          affected_channels: stepAnomalies
        });
      }

      return findings;
    }

    /**
     * Detects RFI, dead channels, and ADC saturation using robust statistics:
     * - Median Absolute Deviation (MAD)
     * - Spectral Kurtosis
     * - Saturated / Dead channel inspection
     */
    analyzeRFIAndQuality(intensities, freqsHz, sigmaThreshold = 4.0) {
      const n = intensities.length;
      const findings = [];
      if (n < 4) return { findings, flaggedIndices: [], robustSigma: 0, median: 0, kurtosis: 0 };

      // 1. Compute Median & MAD (Median Absolute Deviation)
      const sorted = [...intensities].sort((a, b) => a - b);
      const median = sorted[Math.floor(n / 2)];

      const absDiffs = intensities.map(v => Math.abs(v - median)).sort((a, b) => a - b);
      const mad = absDiffs[Math.floor(n / 2)];
      const robustSigma = Math.max(1e-6, CONSTANTS.NORMAL_MAD_FACTOR * mad);

      // 2. Identify Dead Channels (zero variance or zero level across array)
      const deadChannels = [];
      const maxVal = Math.max(...intensities);
      const satChannels = [];

      // Check clipping threshold (e.g. within 0.1% of max plateau or 16-bit int limit)
      for (let i = 0; i < n; i++) {
        if (intensities[i] === 0.0) deadChannels.push(i);
        if (intensities[i] > 0 && maxVal > 50 && intensities[i] >= maxVal * 0.999 && (i > 0 && intensities[i - 1] === intensities[i])) {
          satChannels.push(i);
        }
      }

      if (deadChannels.length > 0) {
        findings.push({
          id: 'instrument.dead_channels',
          category: 'INSTRUMENT',
          severity: 'WARNING',
          impact: 'LOCALIZED',
          description: `Detectados ${deadChannels.length} canales muertos (amplitud o varianza nula).`,
          rationale: 'Canales con fallo de receptor o atenuación extrema deben enmascararse.',
          affected_channels: deadChannels
        });
      }

      if (satChannels.length > 0) {
        findings.push({
          id: 'instrument.adc_saturation',
          category: 'INSTRUMENT',
          severity: 'ERROR',
          impact: 'BLOCKING',
          description: `Detectada saturación del conversor ADC en ${satChannels.length} canales.`,
          rationale: 'El recorte produce intermodulación no lineal en todo el ancho de banda.',
          affected_channels: satChannels
        });
      }

      // 3. Robust RFI Thresholding
      const flaggedIndices = [];
      const thresholdVal = median + sigmaThreshold * robustSigma;

      for (let i = 0; i < n; i++) {
        if (intensities[i] > thresholdVal) {
          flaggedIndices.push(i);
        }
      }

      const rfiPercentage = (flaggedIndices.length / n) * 100.0;
      if (flaggedIndices.length > 0) {
        const severity = rfiPercentage > 15.0 ? 'ERROR' : 'WARNING';
        findings.push({
          id: 'rfi.carrier_spikes.detected',
          category: 'RFI',
          severity: severity,
          impact: rfiPercentage > 15.0 ? 'BLOCKING' : 'LOCALIZED',
          description: `Detectada interferencia de radiofrecuencia (RFI) en ${flaggedIndices.length} canales (${rfiPercentage.toFixed(1)}% del espectro, umbral ${sigmaThreshold}σ).`,
          rationale: 'Portadoras terrestres (móviles, radar, radioenlaces) distorsionan la emisión cósmica.',
          affected_channels: flaggedIndices
        });
      }

      // 4. Excess Kurtosis calculation
      let mean = 0.0;
      for (let i = 0; i < n; i++) mean += intensities[i];
      mean /= n;

      let m2 = 0.0;
      let m4 = 0.0;
      for (let i = 0; i < n; i++) {
        const diff = intensities[i] - mean;
        m2 += diff * diff;
        m4 += Math.pow(diff, 4);
      }
      m2 /= n;
      m4 /= n;

      const kurtosis = m2 > 0 ? (m4 / (m2 * m2)) - 3.0 : 0.0;

      if (kurtosis > 4.0) {
        findings.push({
          id: 'rfi.high_kurtosis',
          category: 'RFI',
          severity: 'WARNING',
          impact: 'LOCALIZED',
          description: `Kurtosis espectral anómala (K = ${kurtosis.toFixed(2)} > 3.0). Distribución no gaussiana.`,
          rationale: 'Elevada probabilidad de pulsos de radar o señales moduladas no térmicas en la banda.'
        });
      }

      return {
        findings,
        flaggedIndices,
        deadChannels,
        satChannels,
        median,
        robustSigma,
        thresholdVal,
        kurtosis,
        rfiPercentage
      };
    }

    /**
     * Calculates overall observation readiness score (0 to 100%) and certification state.
     */
    calculateReadiness(findings) {
      let score = 100;
      let errorCount = 0;
      let warningCount = 0;
      let infoCount = 0;

      findings.forEach(f => {
        if (f.severity === 'ERROR') {
          score -= 35;
          errorCount++;
        } else if (f.severity === 'WARNING') {
          score -= 10;
          warningCount++;
        } else {
          score -= 2;
          infoCount++;
        }
      });

      score = Math.max(0, Math.min(100, score));

      let state = 'PASS';
      let stateBadge = 'CERTIFICADO';
      if (errorCount > 0 || score < 50) {
        state = 'REJECTED';
        stateBadge = 'BLOQUEADO / RECHAZADO';
      } else if (warningCount > 0 || score < 90) {
        state = 'PASS_WITH_WARNINGS';
        stateBadge = 'APROBADO CON ADVERTENCIAS';
      }

      return {
        score,
        state,
        stateBadge,
        errorCount,
        warningCount,
        infoCount
      };
    }

    /**
     * Web Audio RFI & Signal Sonifier:
     * Generates auditory representations of:
     * 1. 'clean': Thermal Gaussian cosmic noise
     * 2. 'carrier_rfi': Intense persistent narrowband sinusoidal whistle
     * 3. 'radar_burst': Periodic sharp pulsed radar interference
     * 4. 'mitigated': Post-RFI flagged and cleaned signal
     */
    initAudio() {
      if (!this.audioCtx) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        this.audioCtx = new AudioContext();
      }
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume();
      }
    }

    stopAudio() {
      this.isAudioRunning = false;
      this.activeAudioNodes.forEach(node => {
        try {
          if (node.stop) node.stop();
          if (node.disconnect) node.disconnect();
        } catch (e) {}
      });
      this.activeAudioNodes = [];
    }

    playAudioDemo(mode = 'clean', durationSec = 6.0, onComplete = null) {
      this.initAudio();
      this.stopAudio();
      this.isAudioRunning = true;

      const ctx = this.audioCtx;
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);

      // Generate base thermal noise
      for (let i = 0; i < bufferSize; i++) {
        const u1 = Math.max(1e-12, Math.random());
        const u2 = Math.random();
        output[i] = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2) * 0.12;
      }

      const noiseSource = ctx.createBufferSource();
      noiseSource.buffer = noiseBuffer;
      noiseSource.loop = true;

      const bpf = ctx.createBiquadFilter();
      bpf.type = 'bandpass';
      bpf.frequency.value = 1000;
      bpf.Q.value = 3.0;

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.3, ctx.currentTime);

      noiseSource.connect(bpf);
      bpf.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noiseSource.start();
      this.activeAudioNodes.push(noiseSource, bpf, noiseGain);

      // Add specific RFI interference signatures
      if (mode === 'carrier_rfi') {
        // Narrowband continuous sinusoidal whistle
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = 1420; // 1420 Hz audible whistle
        const oscGain = ctx.createGain();
        oscGain.gain.setValueAtTime(0.28, ctx.currentTime);
        osc.connect(oscGain);
        oscGain.connect(ctx.destination);
        osc.start();
        this.activeAudioNodes.push(osc, oscGain);
      } else if (mode === 'radar_burst') {
        // Periodic pulsed radar chirps (5 Hz repetition)
        const radarOsc = ctx.createOscillator();
        radarOsc.type = 'sawtooth';
        radarOsc.frequency.value = 650;

        const radarGain = ctx.createGain();
        radarGain.gain.setValueAtTime(0.001, ctx.currentTime);

        const now = ctx.currentTime;
        const period = 0.25; // 4 bursts per second
        const count = Math.floor(durationSec / period);
        for (let i = 0; i < count; i++) {
          const tPulse = now + i * period;
          radarGain.gain.setValueAtTime(0.001, tPulse);
          radarGain.gain.linearRampToValueAtTime(0.35, tPulse + 0.02);
          radarGain.gain.linearRampToValueAtTime(0.001, tPulse + 0.08);
        }

        radarOsc.connect(radarGain);
        radarGain.connect(ctx.destination);
        radarOsc.start();
        this.activeAudioNodes.push(radarOsc, radarGain);
      } else if (mode === 'mitigated') {
        // Notch filtered cleaned noise
        const notch = ctx.createBiquadFilter();
        notch.type = 'notch';
        notch.frequency.value = 1420;
        notch.Q.value = 8.0;
        noiseGain.connect(notch);
        notch.connect(ctx.destination);
        this.activeAudioNodes.push(notch);
      }

      setTimeout(() => {
        this.stopAudio();
        if (onComplete) onComplete();
      }, durationSec * 1000);
    }
  }

  window.ROVEngine = ROVEngine;
})(window);
