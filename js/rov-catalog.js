/**
 * Radio Observation Validator (ROV) — Deterministic Reference Observations
 *
 * Uses a seeded PRNG (Mulberry32) so every reference case produces exact,
 * reproducible spectra across runs and browsers.
 */

(function (window) {
  'use strict';

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function gaussianNoise(rand) {
    const u1 = Math.max(1e-12, rand());
    const u2 = rand();
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  }

  function createSpectrum(params) {
    const {
      id,
      seed = 1420,
      name,
      name_en,
      shortLabel,
      shortLabel_en,
      description,
      description_en,
      metadata,
      nChannels = 512,
      freqStartHz = 1419.0e6,
      freqEndHz = 1422.0e6,
      baselineLevel = 8.0,
      baseNoise = 0.6,
      astronomicalLine = null,
      rfiSpikes = [],
      deadChannels = [],
      adcSaturationLevel = null,
      timeSequence = null,
      nonUniformGrid = false
    } = params;

    const rand = mulberry32(seed);
    const freqs = new Float64Array(nChannels);
    const intensities = new Float64Array(nChannels);
    const df = (freqEndHz - freqStartHz) / (nChannels - 1);

    for (let i = 0; i < nChannels; i++) {
      if (nonUniformGrid && i === Math.floor(nChannels / 2)) {
        freqs[i] = freqStartHz + i * df + 2.5 * df;
      } else {
        freqs[i] = freqStartHz + i * df;
      }

      let val = baselineLevel + gaussianNoise(rand) * baseNoise;

      if (astronomicalLine) {
        const dF = freqs[i] - astronomicalLine.centerHz;
        val += astronomicalLine.amp * Math.exp(-0.5 * Math.pow(dF / astronomicalLine.widthHz, 2));
      }

      for (let r = 0; r < rfiSpikes.length; r++) {
        const spike = rfiSpikes[r];
        const dF = freqs[i] - spike.centerHz;
        val += spike.amp * Math.exp(-0.5 * Math.pow(dF / spike.widthHz, 2));
      }

      if (adcSaturationLevel !== null && val > adcSaturationLevel) {
        val = adcSaturationLevel;
      }

      intensities[i] = Math.max(0.0, val);
    }

    deadChannels.forEach((ch) => {
      if (ch >= 0 && ch < nChannels) {
        intensities[ch] = 0.0;
      }
    });

    const nSteps = (timeSequence && timeSequence.nSteps) || 30;
    const dt = (timeSequence && timeSequence.dtSec) || 1.0;
    const dtDays = dt / 86400.0;
    const baseMjd = 60450.5;
    const timesMjd = [];

    let accTime = baseMjd;
    for (let s = 0; s < nSteps; s++) {
      if (s > 0) {
        accTime += dtDays;
        if (timeSequence && timeSequence.injectGap && s === 15) {
          accTime += 8.0 * dtDays;
        }
        if (timeSequence && timeSequence.injectBackward && s === 20) {
          accTime -= 3.0 * dtDays;
        }
      }
      timesMjd.push(accTime);
    }

    return {
      id,
      name,
      name_en: name_en || name,
      shortLabel: shortLabel || name,
      shortLabel_en: shortLabel_en || shortLabel || name_en || name,
      description,
      description_en: description_en || description,
      metadata,
      nChannels,
      freqsHz: Array.from(freqs),
      intensities: Array.from(intensities),
      timesMjd
    };
  }

  const CATALOG = [
    createSpectrum({
      id: 'fast-hi-clean',
      seed: 142001,
      name: 'FAST 21 cm H I — Escaneo calibrado limpio',
      name_en: 'FAST 21 cm H I — Clean calibrated scan',
      shortLabel: 'FAST 21 cm (limpio)',
      shortLabel_en: 'FAST 21 cm (clean)',
      description: 'Caso de referencia sintético calibrado en temperatura (K), marco LSRK, escala UTC, elevación 74.8° y línea H I galáctica limpia sin RFI ni pérdidas.',
      description_en: 'Synthetic reference case calibrated in temperature (K), LSRK frame, UTC time scale, 74.8° elevation, and clean Galactic H I line with no RFI or dropouts.',
      metadata: {
        obs_id: 'FAST-2023-HI-0042',
        telescope: 'FAST 500 m (Guizhou)',
        receiver: '19-Beam Cryogenic L-Band',
        target: { name: 'G054.2+08.5', ra_deg: 290.0, dec_deg: 21.5, glon_deg: 54.2, glat_deg: 8.5 },
        elevation_deg: 74.8,
        integration_time_s: 1.0,
        time_scale: 'UTC',
        freq_unit: 'MHz',
        spectral_frame: 'LSRK',
        intensity_unit: 'K',
        calibration_status: 'TEMPERATURE_CALIBRATED',
        rest_frequency_hz: 1420405751.768
      },
      nChannels: 512,
      baselineLevel: 8.0,
      baseNoise: 0.35,
      astronomicalLine: { centerHz: 1420405751.768, widthHz: 180e3, amp: 24.5 },
      timeSequence: { nSteps: 40, dtSec: 1.0 }
    }),

    createSpectrum({
      id: 'sdr-carrier-rfi',
      seed: 142002,
      name: 'Receptor SDR urbano — 3 portadoras RFI estrechas',
      name_en: 'Urban SDR receiver — 3 narrowband RFI carriers',
      shortLabel: 'SDR con RFI estrecha',
      shortLabel_en: 'SDR with narrowband RFI',
      description: 'Espectro sin calibración en temperatura (cuentas relativas ADU, marco TOPOCENT) con emisión H I y tres portadoras estrechas locales (> 10σ) que requieren enmascarado.',
      description_en: 'Uncalibrated spectrum in relative ADU counts (TOPOCENT frame) containing H I emission and three local narrowband carriers (> 10σ) requiring masking.',
      metadata: {
        obs_id: 'SDR-URBAN-HI-0104',
        telescope: 'Parabólica universitaria 2.4 m',
        receiver: 'RTL-SDR v4 + LNA banda L',
        target: { name: 'Taurus / Anticenter', ra_deg: 83.6, dec_deg: 22.0, glon_deg: 184.5, glat_deg: -5.7 },
        elevation_deg: 52.0,
        integration_time_s: 0.5,
        time_scale: 'UTC',
        freq_unit: 'MHz',
        spectral_frame: 'TOPOCENT',
        intensity_unit: 'ADU',
        calibration_status: 'RELATIVE',
        rest_frequency_hz: 1420405751.768
      },
      nChannels: 512,
      baselineLevel: 850.0,
      baseNoise: 6.5,
      astronomicalLine: { centerHz: 1420405751.768, widthHz: 220e3, amp: 140.0 },
      rfiSpikes: [
        { centerHz: 1419.65e6, widthHz: 9e3, amp: 290.0 },
        { centerHz: 1421.22e6, widthHz: 11e3, amp: 360.0 },
        { centerHz: 1421.80e6, widthHz: 8e3, amp: 220.0 }
      ],
      timeSequence: { nSteps: 40, dtSec: 0.5 }
    }),

    createSpectrum({
      id: 'dish-gaps-dead-channels',
      seed: 142003,
      name: 'Escaneo 3 m — Hueco temporal, canales muertos y marco UNKNOWN',
      name_en: '3 m scan — Time gap, dead channels, and UNKNOWN frame',
      shortLabel: 'Huecos + canales muertos',
      shortLabel_en: 'Gaps + dead channels',
      description: 'Observación afectada por pérdida de paquetes (hueco de 8 s en integración 15), 6 canales muertos en bordes de banda y cabecera sin marco espectral declarado.',
      description_en: 'Observation affected by packet loss (8 s gap at integration 15), 6 dead edge channels, and a header without a declared spectral reference frame.',
      metadata: {
        obs_id: 'ROV-ANOM-TIME-003',
        telescope: 'Radiotelescopio experimental 3 m',
        receiver: 'HackRF One Wideband',
        target: { name: 'Perseus Arm', ra_deg: 120.5, dec_deg: 45.2, glon_deg: 165.2, glat_deg: 32.1 },
        elevation_deg: 38.0,
        integration_time_s: 1.0,
        time_scale: 'UTC',
        freq_unit: 'MHz',
        spectral_frame: 'UNKNOWN',
        intensity_unit: 'ADU',
        calibration_status: 'UNCALIBRATED',
        rest_frequency_hz: 1420405751.768
      },
      nChannels: 512,
      baselineLevel: 420.0,
      baseNoise: 4.0,
      astronomicalLine: { centerHz: 1420405751.768, widthHz: 200e3, amp: 95.0 },
      deadChannels: [0, 1, 2, 509, 510, 511],
      timeSequence: { nSteps: 35, dtSec: 1.0, injectGap: true }
    }),

    createSpectrum({
      id: 'sub-horizon-pointing',
      seed: 142004,
      name: 'Fallo de apuntamiento — RA fuera de rango y elevación baja',
      name_en: 'Pointing fault — Out-of-range RA and low elevation',
      shortLabel: 'Error de apuntamiento',
      shortLabel_en: 'Pointing error',
      description: 'Caso de rechazo por metadatos inválidos: Ascensión Recta de 372.5° fuera de [0°, 360°), elevación de 4.5° (< 12°), calibración no declarada y ausencia de línea.',
      description_en: 'Rejection case due to invalid metadata: Right Ascension 372.5° outside [0°, 360°), elevation 4.5° (< 12°), undeclared calibration, and no spectral line.',
      metadata: {
        obs_id: 'ERR-POINTING-009',
        telescope: 'Antena de banco de pruebas',
        receiver: 'Front-End Banda L',
        target: { name: 'TEST-INVALID', ra_deg: 372.5, dec_deg: -42.0 },
        elevation_deg: 4.5,
        integration_time_s: 2.0,
        time_scale: 'UNKNOWN',
        freq_unit: 'MHz',
        spectral_frame: 'TOPOCENT',
        intensity_unit: 'UNKNOWN',
        calibration_status: 'UNKNOWN',
        rest_frequency_hz: null
      },
      nChannels: 512,
      baselineLevel: 12.0,
      baseNoise: 1.1,
      astronomicalLine: null,
      timeSequence: { nSteps: 20, dtSec: 2.0 }
    }),

    createSpectrum({
      id: 'adc-saturation-high-kurtosis',
      seed: 142005,
      name: 'Saturación ADC — Recorte plano por transmisor cercano',
      name_en: 'ADC saturation — Flat clipping from nearby transmitter',
      shortLabel: 'Saturación de ADC',
      shortLabel_en: 'ADC saturation',
      description: 'Interferencia intensa recorta el conversor A/D de 12 bits produciendo una meseta plana en el techo dinámico (25.0 ADU) e intermodulación no lineal bloqueante.',
      description_en: 'Strong interference clips the 12-bit A/D converter, producing a flat plateau at the dynamic ceiling (25.0 ADU) and blocking nonlinear intermodulation.',
      metadata: {
        obs_id: 'RFI-SAT-KURT-012',
        telescope: 'Estación periurbana 2.4 m',
        receiver: 'Receptor SDR 12-bit',
        target: { name: 'Virgo Field', ra_deg: 200.0, dec_deg: 15.0, glon_deg: 340.0, glat_deg: 65.0 },
        elevation_deg: 42.0,
        integration_time_s: 1.0,
        time_scale: 'UTC',
        freq_unit: 'MHz',
        spectral_frame: 'TOPOCENT',
        intensity_unit: 'ADU',
        calibration_status: 'RAW_COUNTS',
        rest_frequency_hz: 1420405751.768
      },
      nChannels: 512,
      baselineLevel: 8.0,
      baseNoise: 0.7,
      astronomicalLine: { centerHz: 1420.4e6, widthHz: 180e3, amp: 10.0 },
      rfiSpikes: [
        { centerHz: 1420.9e6, widthHz: 55e3, amp: 55.0 }
      ],
      adcSaturationLevel: 25.0,
      timeSequence: { nSteps: 30, dtSec: 1.0 }
    }),

    createSpectrum({
      id: 'm31-andromeda-large-vrad',
      seed: 142006,
      name: 'M31 (Andrómeda) — Línea H I ancha con corrimiento Doppler',
      name_en: 'M31 (Andromeda) — Broad Doppler-shifted H I line',
      shortLabel: 'M31 (corrimiento Doppler)',
      shortLabel_en: 'M31 (Doppler shift)',
      description: 'Perfil extragaláctico ancho (~650 kHz) desplazado hacia ~1421.83 MHz por velocidad radial de aproximación (-300 km/s). Verifica que una línea ancha no se flaguee falsamente como RFI.',
      description_en: 'Broad extragalactic profile (~650 kHz) shifted toward ~1421.83 MHz by approaching radial velocity (-300 km/s). Verifies that a broad line is not falsely flagged as RFI.',
      metadata: {
        obs_id: 'M31-EXTRAGALACTIC-088',
        telescope: 'Effelsberg 100 m (perfil sintético)',
        receiver: 'Secondary Focus 21 cm Multibeam',
        target: { name: 'M31', ra_deg: 10.68, dec_deg: 41.27, glon_deg: 121.17, glat_deg: -21.57 },
        elevation_deg: 58.0,
        integration_time_s: 5.0,
        time_scale: 'UTC',
        freq_unit: 'MHz',
        spectral_frame: 'LSRK',
        intensity_unit: 'K',
        calibration_status: 'TEMPERATURE_CALIBRATED',
        rest_frequency_hz: 1420405751.768
      },
      nChannels: 512,
      baselineLevel: 6.5,
      baseNoise: 0.32,
      astronomicalLine: { centerHz: 1421.83e6, widthHz: 320e3, amp: 16.5 },
      timeSequence: { nSteps: 25, dtSec: 5.0 }
    })
  ];

  window.ROVCatalog = CATALOG;
})(window);
