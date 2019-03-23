/**
 * Radio Observation Validator (ROV) — Technical Canvas Plotter
 *
 * Publication-style 2D canvas renderer for:
 *  1. Spectral profile with local robust baseline, RFI threshold envelope and channel flags
 *  2. Temporal sample interval sequence (Delta t_i) for gap / monotonicity inspection
 */

(function (window) {
  'use strict';

  function readPlotPalette() {
    const cs = window.getComputedStyle(document.documentElement);
    const get = (prop, fallback) => (cs.getPropertyValue(prop) || '').trim() || fallback;
    return {
      bg: get('--plot-bg', '#ffffff'),
      frame: get('--plot-frame', '#666666'),
      grid: get('--plot-grid', '#e2e2e2'),
      ink: get('--plot-ink', '#111111'),
      muted: get('--plot-muted', '#555555'),
      curve: get('--plot-curve', '#111111'),
      baseline: get('--plot-base', '#666666'),
      threshold: get('--plot-threshold', '#b80000'),
      restLine: get('--plot-rest', '#1a6633'),
      rfiFill: get('--plot-rfi-fill', 'rgba(204, 85, 0, 0.22)'),
      satFill: get('--plot-sat-fill', 'rgba(176, 0, 0, 0.24)'),
      deadFill: get('--plot-dead-fill', 'rgba(115, 115, 115, 0.28)'),
      crosshair: get('--plot-crosshair', 'rgba(0, 0, 0, 0.42)'),
      gapColor: get('--plot-gap', '#cc5500'),
      errColor: get('--plot-err', '#b00000')
    };
  }

  const FONT_MONO = '11px "Liberation Mono", "DejaVu Sans Mono", Consolas, "Courier New", monospace';
  const FONT_LABEL = '12px "Trebuchet MS", Verdana, Helvetica, Arial, sans-serif';

  class ROVPlotter {
    constructor(canvasId, readoutId) {
      this.canvas = document.getElementById(canvasId);
      this.readoutEl = document.getElementById(readoutId);
      this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
      this.cursor = null;
      this.mode = 'spectrum'; // 'spectrum' | 'time'
      this.lastData = null;
      this.lang = 'es';

      this._initEvents();
    }

    setLanguage(lang) {
      this.lang = lang === 'en' ? 'en' : 'es';
      if (this.lastData) this.render(this.lastData);
    }

    setMode(mode) {
      this.mode = mode === 'time' ? 'time' : 'spectrum';
      this.cursor = null;
      if (this.lastData) this.render(this.lastData);
    }

    _initEvents() {
      if (!this.canvas) return;

      this.canvas.addEventListener('mousemove', (e) => {
        const rect = this.canvas.getBoundingClientRect();
        this.cursor = {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top
        };
        if (this.lastData) this.render(this.lastData);
      });

      this.canvas.addEventListener('mouseleave', () => {
        this.cursor = null;
        if (this.lastData) this.render(this.lastData);
      });
    }

    _setupHiDPI() {
      const dpr = window.devicePixelRatio || 1;
      const rect = this.canvas.getBoundingClientRect();
      const width = Math.max(300, Math.floor(rect.width));
      const height = Math.max(240, Math.floor(rect.height));

      if (this.canvas.width !== width * dpr || this.canvas.height !== height * dpr) {
        this.canvas.width = width * dpr;
        this.canvas.height = height * dpr;
      }
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { width, height };
    }

    _setReadout(text) {
      if (this.readoutEl) this.readoutEl.textContent = text;
    }

    render(data) {
      if (!this.canvas || !this.ctx) return;
      this.lastData = data;
      const dims = this._setupHiDPI();

      if (this.mode === 'time') {
        this._renderTimeIntervals(data, dims);
      } else {
        this._renderSpectrum(data, dims);
      }
    }

    _renderSpectrum(data, { width, height }) {
      const ctx = this.ctx;
      const PALETTE = readPlotPalette();
      ctx.fillStyle = PALETTE.bg;
      ctx.fillRect(0, 0, width, height);

      const { freqsHz, intensities, analysisResult, metadata } = data;
      if (!freqsHz || !intensities || freqsHz.length < 2) {
        ctx.fillStyle = PALETTE.muted;
        ctx.font = FONT_LABEL;
        ctx.textAlign = 'center';
        const isEn = this.lang === 'en';
        ctx.fillText(isEn ? 'No valid spectrum to render.' : 'Sin espectro válido para representar.', width / 2, height / 2);
        this._setReadout(isEn ? 'No spectral data.' : 'Sin datos espectrales.');
        return;
      }

      const padLeft = 68;
      const padRight = 32;
      const padTop = 24;
      const padBottom = 46;
      const pLeft = padLeft;
      const pRight = width - padRight;
      const pTop = padTop;
      const pBottom = height - padBottom;
      const pW = pRight - pLeft;
      const pH = pBottom - pTop;

      const n = Math.min(freqsHz.length, intensities.length);
      const freqUnit = metadata && metadata.freq_unit && metadata.freq_unit !== 'UNKNOWN'
        ? metadata.freq_unit
        : 'UNKNOWN';
      const scaleFreqDiv = freqUnit === 'UNKNOWN' && freqsHz[0] < 1e5 ? 1.0 : 1e6;
      const isEn = this.lang === 'en';
      const undeclaredUnit = isEn ? 'undeclared unit' : undeclaredUnit;
      const xAxisUnit = freqUnit === 'UNKNOWN' && scaleFreqDiv === 1.0 ? undeclaredUnit : 'MHz';

      const fVals = new Float64Array(n);
      let fMin = Infinity;
      let fMax = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;

      for (let i = 0; i < n; i++) {
        const f = freqsHz[i] / scaleFreqDiv;
        fVals[i] = f;
        if (Number.isFinite(f)) {
          if (f < fMin) fMin = f;
          if (f > fMax) fMax = f;
        }
        const y = intensities[i];
        if (Number.isFinite(y)) {
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }

      if (!Number.isFinite(fMin) || !Number.isFinite(fMax) || fMax <= fMin) {
        fMin = 0;
        fMax = n - 1;
      }
      if (!Number.isFinite(minY) || !Number.isFinite(maxY)) {
        minY = 0;
        maxY = 10;
      }
      minY = Math.min(0.0, minY);
      const ySpan = Math.max(1e-3, maxY - minY);
      maxY = maxY + ySpan * 0.12;

      const scaleX = (f) => pLeft + ((f - fMin) / (fMax - fMin)) * pW;
      const scaleY = (y) => pBottom - ((y - minY) / (maxY - minY)) * pH;

      // 1. Grid & axes ticks
      ctx.strokeStyle = PALETTE.grid;
      ctx.lineWidth = 1;
      ctx.font = FONT_MONO;
      ctx.fillStyle = PALETTE.muted;

      const numXTicks = width < 560 ? 4 : 6;
      for (let i = 0; i <= numXTicks; i++) {
        const valX = fMin + (i * (fMax - fMin)) / numXTicks;
        const px = Math.round(scaleX(valX)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(px, pTop);
        ctx.lineTo(px, pBottom);
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillText(valX.toFixed(2), px, pBottom + 16);
      }

      const numYTicks = 5;
      for (let i = 0; i <= numYTicks; i++) {
        const valY = minY + (i * (maxY - minY)) / numYTicks;
        const py = Math.round(scaleY(valY)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(pLeft, py);
        ctx.lineTo(pRight, py);
        ctx.stroke();

        ctx.textAlign = 'right';
        ctx.fillText(valY >= 100 ? valY.toFixed(0) : valY.toFixed(1), pLeft - 8, py + 4);
      }

      // 2. Shaded flag bands (dead, RFI, ADC saturation)
      const barW = Math.max(2, pW / n);
      if (analysisResult && analysisResult.deadChannels) {
        ctx.fillStyle = PALETTE.deadFill;
        analysisResult.deadChannels.forEach((idx) => {
          const px = scaleX(fVals[idx]);
          ctx.fillRect(px - barW / 2, pTop, Math.max(3, barW), pH);
        });
      }

      if (analysisResult && analysisResult.flaggedIndices) {
        ctx.fillStyle = PALETTE.rfiFill;
        analysisResult.flaggedIndices.forEach((idx) => {
          const px = scaleX(fVals[idx]);
          ctx.fillRect(px - barW / 2, pTop, barW, pH);
        });
      }

      if (analysisResult && analysisResult.satChannels) {
        ctx.fillStyle = PALETTE.satFill;
        analysisResult.satChannels.forEach((idx) => {
          const px = scaleX(fVals[idx]);
          ctx.fillRect(px - barW / 2, pTop, Math.max(3, barW), pH);
        });
      }

      // 3. Declared rest frequency marker (if inside range)
      if (metadata && Number.isFinite(metadata.rest_frequency_hz)) {
        const restVal = metadata.rest_frequency_hz / scaleFreqDiv;
        if (restVal >= fMin && restVal <= fMax) {
          const rx = Math.round(scaleX(restVal)) + 0.5;
          ctx.strokeStyle = PALETTE.restLine;
          ctx.lineWidth = 1;
          ctx.setLineDash([2, 3]);
          ctx.beginPath();
          ctx.moveTo(rx, pTop);
          ctx.lineTo(rx, pBottom);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = PALETTE.restLine;
          ctx.font = FONT_MONO;
          ctx.textAlign = 'left';
          ctx.fillText(`ν₀ ${restVal.toFixed(3)}`, Math.min(rx + 4, pRight - 72), pTop + 12);
        }
      }

      // 4. Local robust baseline and threshold envelope
      if (analysisResult && analysisResult.baseline && analysisResult.thresholdCurve) {
        // Baseline
        ctx.strokeStyle = PALETTE.baseline;
        ctx.lineWidth = 1.1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < n; i++) {
          const b = analysisResult.baseline[i];
          if (!Number.isFinite(b) || !Number.isFinite(fVals[i])) {
            started = false;
            continue;
          }
          const px = scaleX(fVals[i]);
          const py = scaleY(b);
          if (!started) {
            ctx.moveTo(px, py);
            started = true;
          } else {
            ctx.lineTo(px, py);
          }
        }
        ctx.stroke();

        // Threshold envelope
        ctx.strokeStyle = PALETTE.threshold;
        ctx.lineWidth = 1.1;
        ctx.setLineDash([6, 3]);
        ctx.beginPath();
        started = false;
        for (let i = 0; i < n; i++) {
          const th = analysisResult.thresholdCurve[i];
          if (!Number.isFinite(th) || !Number.isFinite(fVals[i])) {
            started = false;
            continue;
          }
          const px = scaleX(fVals[i]);
          const py = scaleY(Math.min(maxY, th));
          if (!started) {
            ctx.moveTo(px, py);
            started = true;
          } else {
            ctx.lineTo(px, py);
          }
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 5. Observed spectrum polyline
      ctx.strokeStyle = PALETTE.curve;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      let drawing = false;
      for (let i = 0; i < n; i++) {
        const y = intensities[i];
        if (!Number.isFinite(y) || !Number.isFinite(fVals[i])) {
          drawing = false;
          continue;
        }
        const px = scaleX(fVals[i]);
        const py = scaleY(y);
        if (!drawing) {
          ctx.moveTo(px, py);
          drawing = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();

      // 6. Plot bounding box
      ctx.strokeStyle = PALETTE.frame;
      ctx.lineWidth = 1;
      ctx.strokeRect(pLeft + 0.5, pTop + 0.5, pW, pH);

      // 7. Axis titles
      const intUnit = metadata && metadata.intensity_unit && metadata.intensity_unit !== 'UNKNOWN'
        ? metadata.intensity_unit
        : undeclaredUnit;
      const frameTag = metadata && metadata.spectral_frame ? metadata.spectral_frame : 'UNKNOWN';

      ctx.fillStyle = PALETTE.ink;
      ctx.font = FONT_LABEL;
      ctx.textAlign = 'center';
      ctx.fillText(isEn ? `Frequency [${xAxisUnit}] — Frame: ${frameTag}` : `Frecuencia [${xAxisUnit}] — Marco: ${frameTag}`, pLeft + pW / 2, pBottom + 36);

      ctx.save();
      ctx.translate(16, pTop + pH / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(isEn ? `Intensity [${intUnit}]` : `Intensidad [${intUnit}]`, 0, 0);
      ctx.restore();

      // 8. Cursor crosshair & fixed status bar readout
      if (
        this.cursor &&
        this.cursor.x >= pLeft &&
        this.cursor.x <= pRight &&
        this.cursor.y >= pTop &&
        this.cursor.y <= pBottom
      ) {
        const fracX = (this.cursor.x - pLeft) / pW;
        const idx = Math.min(n - 1, Math.max(0, Math.round(fracX * (n - 1))));
        const curF = fVals[idx];
        const curY = intensities[idx];
        const curBase = analysisResult && analysisResult.baseline ? analysisResult.baseline[idx] : NaN;
        const isRFI = analysisResult && analysisResult.flaggedIndices.includes(idx);
        const isDead = analysisResult && analysisResult.deadChannels.includes(idx);
        const isSat = analysisResult && analysisResult.satChannels.includes(idx);

        const curPx = scaleX(curF);
        const curPy = Number.isFinite(curY) ? scaleY(curY) : pBottom;

        ctx.strokeStyle = PALETTE.crosshair;
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(curPx, pTop);
        ctx.lineTo(curPx, pBottom);
        ctx.moveTo(pLeft, curPy);
        ctx.lineTo(pRight, curPy);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = isSat ? PALETTE.errColor : isRFI ? PALETTE.gapColor : isDead ? PALETTE.muted : PALETTE.curve;
        ctx.beginPath();
        ctx.arc(curPx, curPy, 3.5, 0, 2 * Math.PI);
        ctx.fill();

        const flagLabel = !Number.isFinite(curY)
          ? (isEn ? 'NON-FINITE (NaN/Inf)' : 'NO FINITO (NaN/Inf)')
          : isSat
            ? (isEn ? 'FLAG: ADC SATURATION' : 'FLAG: SATURACIÓN ADC')
            : isDead
              ? (isEn ? 'FLAG: DEAD CHANNEL' : 'FLAG: CANAL MUERTO')
              : isRFI
                ? (isEn ? 'FLAG: NARROWBAND RFI' : 'FLAG: RFI ESTRECHA')
                : 'USABLE';
        const baseStr = Number.isFinite(curBase) ? ` | ${isEn ? 'Local baseline' : 'Base local'}: ${curBase.toFixed(2)} ${intUnit}` : '';
        const yStr = Number.isFinite(curY) ? `${curY.toFixed(2)} ${intUnit}` : 'NaN';
        this._setReadout(`${isEn ? 'Channel' : 'Canal'} ${idx} | ν = ${curF.toFixed(4)} ${xAxisUnit} | ${isEn ? 'Intensity' : 'Intensidad'}: ${yStr}${baseStr} | ${flagLabel}`);
      } else {
        this._setReadout(
          isEn ? `Band: ${fMin.toFixed(3)} – ${fMax.toFixed(3)} ${xAxisUnit} (${n} channels) — Move cursor over the plot to inspect channel by channel.` : `Banda: ${fMin.toFixed(3)} – ${fMax.toFixed(3)} ${xAxisUnit} (${n} canales) — Mueva el cursor sobre el gráfico para inspeccionar canal por canal.`
        );
      }
    }

    _renderTimeIntervals(data, { width, height }) {
      const ctx = this.ctx;
      const PALETTE = readPlotPalette();
      ctx.fillStyle = PALETTE.bg;
      ctx.fillRect(0, 0, width, height);

      const { timeReport, metadata } = data;
      const isEn = this.lang === 'en';
      if (!timeReport || !timeReport.evaluable || !timeReport.dtsSec || timeReport.dtsSec.length === 0) {
        ctx.fillStyle = PALETTE.muted;
        ctx.font = FONT_LABEL;
        ctx.textAlign = 'center';
        ctx.fillText(isEn ? 'No evaluable time series (1D observation or < 2 timestamps).' : 'Sin serie temporal evaluable (observación 1D o < 2 marcas temporales).', width / 2, height / 2);
        this._setReadout(isEn ? 'Time sequence: NOT EVALUABLE (no timestamp series in observation).' : 'Secuencia temporal: NOT EVALUABLE (sin serie de tiempos en la observación).');
        return;
      }

      const dts = timeReport.dtsSec;
      const n = dts.length;
      const padLeft = 68;
      const padRight = 32;
      const padTop = 24;
      const padBottom = 46;
      const pLeft = padLeft;
      const pRight = width - padRight;
      const pTop = padTop;
      const pBottom = height - padBottom;
      const pW = pRight - pLeft;
      const pH = pBottom - pTop;

      const minY = Math.min(0, Math.min(...dts) * 1.1);
      const maxRef = Math.max(
        Math.max(...dts),
        Number.isFinite(timeReport.medianDtSec) ? timeReport.medianDtSec * 2.0 : 1.0
      );
      const maxY = maxRef * 1.15;

      const scaleX = (i) => pLeft + ((i + 0.5) / n) * pW;
      const scaleY = (v) => pBottom - ((v - minY) / Math.max(1e-6, maxY - minY)) * pH;

      // Grid
      ctx.strokeStyle = PALETTE.grid;
      ctx.lineWidth = 1;
      ctx.font = FONT_MONO;
      ctx.fillStyle = PALETTE.muted;

      const numYTicks = 5;
      for (let i = 0; i <= numYTicks; i++) {
        const valY = minY + (i * (maxY - minY)) / numYTicks;
        const py = Math.round(scaleY(valY)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(pLeft, py);
        ctx.lineTo(pRight, py);
        ctx.stroke();

        ctx.textAlign = 'right';
        ctx.fillText(`${valY.toFixed(2)}`, pLeft - 8, py + 4);
      }

      const stepLabel = Math.max(1, Math.ceil(n / 8));
      for (let i = 0; i < n; i += stepLabel) {
        const px = Math.round(scaleX(i)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(px, pTop);
        ctx.lineTo(px, pBottom);
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.fillText(`${i}`, px, pBottom + 16);
      }

      // Reference median & gap threshold lines
      if (Number.isFinite(timeReport.medianDtSec)) {
        const medPy = scaleY(timeReport.medianDtSec);
        ctx.strokeStyle = PALETTE.baseline;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(pLeft, medPy);
        ctx.lineTo(pRight, medPy);
        ctx.stroke();

        const gapPy = scaleY(1.5 * timeReport.medianDtSec);
        ctx.strokeStyle = PALETTE.threshold;
        ctx.setLineDash([6, 3]);
        ctx.beginPath();
        ctx.moveTo(pLeft, gapPy);
        ctx.lineTo(pRight, gapPy);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Interval bars
      const barW = Math.max(3, Math.min(18, (pW / n) * 0.65));
      const zeroPy = scaleY(0);
      const gapSet = new Set(timeReport.gapIndices);

      for (let i = 0; i < n; i++) {
        const dt = dts[i];
        const px = scaleX(i);
        const py = scaleY(dt);
        ctx.fillStyle = dt <= 0
          ? PALETTE.errColor
          : gapSet.has(i)
            ? PALETTE.gapColor
            : PALETTE.curve;
        const topY = Math.min(py, zeroPy);
        const barH = Math.max(2, Math.abs(zeroPy - py));
        ctx.fillRect(px - barW / 2, topY, barW, barH);
      }

      // Frame
      ctx.strokeStyle = PALETTE.frame;
      ctx.lineWidth = 1;
      ctx.strokeRect(pLeft + 0.5, pTop + 0.5, pW, pH);

      // Axis labels
      const scaleTag = metadata && metadata.time_scale ? metadata.time_scale : 'UNKNOWN';
      ctx.fillStyle = PALETTE.ink;
      ctx.font = FONT_LABEL;
      ctx.textAlign = 'center';
      ctx.fillText(isEn ? `Transition index i (tᵢ → tᵢ₊₁) — Scale: ${scaleTag}` : `Índice de transición i (tᵢ → tᵢ₊₁) — Escala: ${scaleTag}`, pLeft + pW / 2, pBottom + 36);

      ctx.save();
      ctx.translate(16, pTop + pH / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(isEn ? 'Interval Δt [s]' : 'Intervalo Δt [s]', 0, 0);
      ctx.restore();

      // Hover readout
      if (
        this.cursor &&
        this.cursor.x >= pLeft &&
        this.cursor.x <= pRight &&
        this.cursor.y >= pTop &&
        this.cursor.y <= pBottom
      ) {
        const idx = Math.min(n - 1, Math.max(0, Math.floor(((this.cursor.x - pLeft) / pW) * n)));
        const dt = dts[idx];
        const status = dt < 0
          ? (isEn ? 'ERROR: BACKWARD JUMP' : 'ERROR: SALTO RETRÓGRADO')
          : dt === 0
            ? (isEn ? 'ERROR: DUPLICATE TIMESTAMP' : 'ERROR: TIMESTAMP DUPLICADO')
            : gapSet.has(idx)
              ? (isEn ? 'WARNING: TIME GAP' : 'AVISO: HUECO TEMPORAL')
              : 'NORMAL';
        this._setReadout(`${isEn ? 'Transition' : 'Transición'} ${idx} → ${idx + 1} | Δt = ${dt.toFixed(3)} s | ${isEn ? 'Median' : 'Mediana'}: ${timeReport.medianDtSec.toFixed(3)} s | ${status}`);
      } else {
        this._setReadout(
          isEn ? `${timeReport.count} integrations | median Δt: ${timeReport.medianDtSec.toFixed(3)} s | MAD: ${timeReport.madDtSec.toFixed(4)} s | range [${timeReport.minDtSec.toFixed(2)}, ${timeReport.maxDtSec.toFixed(2)}] s` : `${timeReport.count} integraciones | Δt mediano: ${timeReport.medianDtSec.toFixed(3)} s | MAD: ${timeReport.madDtSec.toFixed(4)} s | rango [${timeReport.minDtSec.toFixed(2)}, ${timeReport.maxDtSec.toFixed(2)}] s`
        );
      }
    }
  }

  window.ROVPlotter = ROVPlotter;
})(window);
