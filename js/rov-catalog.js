/**
 * Radio Observation Validator (ROV) - Benchmark Datasets with Synthetic & Survey Profiles
 */

(function (window) {
  'use strict';

  function createSpectrum(params) {
    const {
      id,
      name,
      description,
      metadata,
      nChannels = 512,
      freqStartHz = 1419.0e6,
      freqEndHz = 1422.0e6,
      baseNoiseK = 1.2,
      astronomicalLine = null, // { centerHz, widthHz, ampK }
      rfiSpikes = [],          // [ { centerHz, widthHz, ampK }, ... ]
      deadChannels = [],       // array of channel indices
      adcSaturationLevel = null, // max clip value
      timeSequence = null,     // { nSteps, dtSec, injectGap, injectBackward }
      nonUniformGrid = false
    } = params;

    const freqs = new Float64Array(nChannels);
    const intensities = new Float64Array(nChannels);
    const df = (freqEndHz - freqStartHz) / (nChannels - 1);

    for (let i = 0; i < nChannels; i++) {
      if (nonUniformGrid && i === Math.floor(nChannels / 2)) {
        freqs[i] = freqStartHz + i * df + 2.5 * df; // injected step jump
      } else {
        freqs[i] = freqStartHz + i * df;
      }

      // Base Gaussian thermal noise
      const u1 = Math.max(1e-12, Math.random());
      const u2 = Math.random();
      let val = 8.0 + Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2) * baseNoiseK;

      // Add astronomical line if present (e.g. 21 cm H I)
      if (astronomicalLine) {
        const dF = freqs[i] - astronomicalLine.centerHz;
        const g = astronomicalLine.ampK * Math.exp(-0.5 * Math.pow(dF / astronomicalLine.widthHz, 2));
        val += g;
      }

      // Add RFI spikes if present
      for (let r = 0; r < rfiSpikes.length; r++) {
        const spike = rfiSpikes[r];
        const dF = freqs[i] - spike.centerHz;
        const g = spike.ampK * Math.exp(-0.5 * Math.pow(dF / spike.widthHz, 2));
        val += g;
      }

      // ADC Saturation
      if (adcSaturationLevel && val > adcSaturationLevel) {
        val = adcSaturationLevel;
      }

      intensities[i] = Math.max(0.0, val);
    }

    // Apply dead channels
    deadChannels.forEach(ch => {
      if (ch >= 0 && ch < nChannels) {
        intensities[ch] = 0.0;
      }
    });

    // Generate times
    const nSteps = (timeSequence && timeSequence.nSteps) || 30;
    const dt = (timeSequence && timeSequence.dtSec) || 1.0;
    const dtDays = dt / 86400.0;
    const baseMjd = 60450.5;
    const timesMjd = [];

    for (let s = 0; s < nSteps; s++) {
      let t = baseMjd + s * dtDays;
      if (timeSequence && timeSequence.injectGap && s === 15) {
        t += 8.0 * dtDays; // 8-second gap
      }
      if (timeSequence && timeSequence.injectBackward && s === 20) {
        t -= 2.0 * dtDays; // Backward time jump
      }
      timesMjd.push(t);
    }

    return {
      id,
      name,
      description,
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
      name: 'FAST 21 cm Survey - Escaneo Certificado (Gold Standard)',
      description: 'Observación de referencia óptima del telescopio FAST. Malla espectral uniforme, metadatos WCS rigurosos, coordenadas zenitales en alto ángulo de elevación (75°), sin canales muertos ni interferencia RFI.',
      metadata: {
        obs_id: 'FAST-2026-HI-0042',
        telescope: 'FAST 500m (Guizhou)',
        receiver: '19-Beam Cryogenic L-Band',
        target: { ra_deg: 290.0, dec_deg: 21.5, glon_deg: 54.2, glat_deg: 8.5 },
        elevation_deg: 74.8,
        integration_time_s: 1.0,
        rest_frequency_hz: 1420405751.768
      },
      nChannels: 512,
      baseNoiseK: 0.35,
      astronomicalLine: { centerHz: 1420405751.768, widthHz: 180e3, ampK: 24.5 },
      timeSequence: { nSteps: 40, dtSec: 1.0 }
    }),

    createSpectrum({
      id: 'sdr-carrier-rfi',
      name: 'Observación SDR con Portadoras RFI Estrechas (4G/LTE)',
      description: 'Espectro adquirido con receptor SDR en entorno urbano/suburbano. Presenta 3 portadoras RFI persistentes intensas (> 12σ) que superan el fondo térmico y deben ser detectadas y enmascaradas mediante MAD.',
      metadata: {
        obs_id: 'SDR-URBAN-HI-0104',
        telescope: 'Parabólica Universitaria 2.4m',
        receiver: 'RTL-SDR v4 + Nooelec Sawbird+ H I',
        target: { ra_deg: 83.6, dec_deg: 22.0, glon_deg: 184.5, glat_deg: -5.7 },
        elevation_deg: 52.0,
        integration_time_s: 0.5,
        rest_frequency_hz: 1420405751.768
      },
      nChannels: 512,
      baseNoiseK: 0.85,
      astronomicalLine: { centerHz: 1420405751.768, widthHz: 220e3, ampK: 12.0 },
      rfiSpikes: [
        { centerHz: 1419.65e6, widthHz: 12e3, ampK: 38.0 },
        { centerHz: 1421.22e6, widthHz: 15e3, ampK: 45.0 },
        { centerHz: 1421.80e6, widthHz: 10e3, ampK: 28.0 }
      ],
      timeSequence: { nSteps: 40, dtSec: 0.5 }
    }),

    createSpectrum({
      id: 'dish-gaps-dead-channels',
      name: 'Escaneo con Huecos Temporales y Canales Muertos',
      description: 'Observación que sufrió interrupciones en la transferencia de datos UDP, generando un hueco temporal de 8 integraciones y 6 canales muertos (amplitud nula) en el borde de la banda pasante del filtro RF.',
      metadata: {
        obs_id: 'ROV-ANOM-TIME-003',
        telescope: 'Radiotelescopio Experimental 3m',
        receiver: 'HackRF One Wideband',
        target: { ra_deg: 120.5, dec_deg: 45.2, glon_deg: 165.2, glat_deg: 32.1 },
        elevation_deg: 38.0,
        integration_time_s: 1.0,
        rest_frequency_hz: 1420405751.768
      },
      nChannels: 512,
      baseNoiseK: 0.65,
      astronomicalLine: { centerHz: 1420405751.768, widthHz: 200e3, ampK: 15.0 },
      deadChannels: [0, 1, 2, 509, 510, 511],
      timeSequence: { nSteps: 35, dtSec: 1.0, injectGap: true }
    }),

    createSpectrum({
      id: 'sub-horizon-pointing',
      name: 'Fallo de Apuntamiento: Elevación Bajo Horizonte y RA Inválida',
      description: 'Prueba de validación estricta de coordenadas. La elevación calculada (4.5°) se sitúa bajo el límite operacional seguro de 12°, y la coordenada de Ascensión Recta (372°) excede el límite trigonométrico de 360°.',
      metadata: {
        obs_id: 'ERR-POINTING-009',
        telescope: 'Telescopio de Prueba',
        receiver: 'Front-End L-Band',
        target: { ra_deg: 372.5, dec_deg: -42.0 }, // Injected invalid RA > 360
        elevation_deg: 4.5,                          // Injected very low altitude
        integration_time_s: 2.0,
        rest_frequency_hz: 1420405751.768
      },
      nChannels: 512,
      baseNoiseK: 1.5,
      astronomicalLine: null,
      timeSequence: { nSteps: 20, dtSec: 2.0 }
    }),

    createSpectrum({
      id: 'adc-saturation-high-kurtosis',
      name: 'Saturación de ADC por Transmisor Terrestre y Alta Kurtosis',
      description: 'Observación afectada por un transmisor de microondas terrestre cercano. Produce un recorte plano (clipping) en la cima del rango del conversor analógico-digital y una kurtosis espectral anómala (K > 8.0).',
      metadata: {
        obs_id: 'RFI-SAT-KURT-012',
        telescope: 'Observatorio Periurbano',
        receiver: 'Receptor SDR 12-bit',
        target: { ra_deg: 200.0, dec_deg: 15.0, glon_deg: 340.0, glat_deg: 65.0 },
        elevation_deg: 42.0,
        integration_time_s: 1.0,
        rest_frequency_hz: 1420405751.768
      },
      nChannels: 512,
      baseNoiseK: 1.0,
      astronomicalLine: { centerHz: 1420.4e6, widthHz: 180e3, ampK: 18.0 },
      rfiSpikes: [
        { centerHz: 1420.9e6, widthHz: 60e3, ampK: 65.0 }
      ],
      adcSaturationLevel: 25.0, // Hard clipping
      timeSequence: { nSteps: 30, dtSec: 1.0 }
    }),

    createSpectrum({
      id: 'm31-andromeda-large-vrad',
      name: 'Galaxia de Andrómeda (M31) - Corrimiento Doppler Extragaláctico',
      description: 'Perfil integrado extragaláctico de la Galaxia de Andrómeda. Su elevada velocidad radial de aproximación (-300 km/s) sitúa la línea de emisión desplazada a ~1421.8 MHz, verificando la flexibilidad del marco espectral.',
      metadata: {
        obs_id: 'M31-EXTRAGALACTIC-088',
        telescope: 'Effelsberg 100m MPIfR',
        receiver: 'Secondary Focus 21cm Multibeam',
        target: { ra_deg: 10.68, dec_deg: 41.27, glon_deg: 121.17, glat_deg: -21.57 },
        elevation_deg: 58.0,
        integration_time_s: 5.0,
        rest_frequency_hz: 1420405751.768
      },
      nChannels: 512,
      baseNoiseK: 0.40,
      astronomicalLine: { centerHz: 1421.83e6, widthHz: 650e3, ampK: 16.5 },
      timeSequence: { nSteps: 25, dtSec: 5.0 }
    })
  ];

  window.ROVCatalog = CATALOG;
})(window);
