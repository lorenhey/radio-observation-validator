/**
 * Radio Observation Validator (ROV) - Canvas & Visual Plotter
 */

(function (window) {
  'use strict';

  class ROVPlotter {
    constructor(spectrumCanvasId) {
      this.canvas = document.getElementById(spectrumCanvasId);
      this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
      this.cursor = null;
      this.lastData = null;

      this._initEvents();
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

    _setupHiDPI(canvas, ctx) {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const displayWidth = Math.floor(rect.width);
      const displayHeight = Math.floor(rect.height);

      if (canvas.width !== displayWidth * dpr || canvas.height !== displayHeight * dpr) {
        canvas.width = displayWidth * dpr;
        canvas.height = displayHeight * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { width: displayWidth, height: displayHeight };
    }

    render(data) {
      if (!this.canvas || !this.ctx) return;
      this.lastData = data;
      const { width, height } = this._setupHiDPI(this.canvas, this.ctx);
      const ctx = this.ctx;

      // Dark observatory background
      ctx.fillStyle = '#080d1a';
      ctx.fillRect(0, 0, width, height);

      const { freqsHz, intensities, analysisResult } = data;
      if (!freqsHz || freqsHz.length < 2) return;

      const padLeft = 70;
      const padRight = 30;
      const padTop = 30;
      const padBottom = 50;

      const pLeft = padLeft;
      const pRight = width - padRight;
      const pTop = padTop;
      const pBottom = height - padBottom;
      const pW = pRight - pLeft;
      const pH = pBottom - pTop;

      const n = freqsHz.length;
      const fMin = freqsHz[0] / 1e6; // MHz
      const fMax = freqsHz[n - 1] / 1e6;

      let minY = 0.0;
      let maxY = -1e9;
      for (let i = 0; i < n; i++) {
        if (intensities[i] > maxY) maxY = intensities[i];
      }
      maxY = Math.max(10.0, maxY * 1.15);

      const scaleX = (fMhz) => pLeft + ((fMhz - fMin) / (fMax - fMin)) * pW;
      const scaleY = (y) => pBottom - ((y - minY) / (maxY - minY)) * pH;

      // 1. Draw Grid
      ctx.strokeStyle = 'rgba(51, 65, 85, 0.45)';
      ctx.lineWidth = 1;
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillStyle = '#94a3b8';

      // X Ticks (Frequency in MHz)
      const numXTicks = 7;
      const stepX = (fMax - fMin) / numXTicks;
      for (let i = 0; i <= numXTicks; i++) {
        const valX = fMin + i * stepX;
        const px = scaleX(valX);
        ctx.beginPath();
        ctx.moveTo(px, pTop); ctx.lineTo(px, pBottom);
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillText(valX.toFixed(2), px, pBottom + 16);
      }

      // Y Ticks (Intensity)
      const numYTicks = 5;
      const stepY = (maxY - minY) / numYTicks;
      for (let i = 0; i <= numYTicks; i++) {
        const valY = minY + i * stepY;
        const py = scaleY(valY);
        ctx.beginPath();
        ctx.moveTo(pLeft, py); ctx.lineTo(pRight, py);
        ctx.stroke();

        ctx.textAlign = 'right';
        ctx.fillText(valY.toFixed(1), pLeft - 8, py + 4);
      }

      // 2. Highlight RFI Flagged Channels (vertical red bars)
      if (analysisResult && analysisResult.flaggedIndices) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
        analysisResult.flaggedIndices.forEach(idx => {
          const f = freqsHz[idx] / 1e6;
          const px = scaleX(f);
          const barW = Math.max(2, pW / n);
          ctx.fillRect(px - barW / 2, pTop, barW, pH);
        });
      }

      // 3. Highlight Dead Channels (dark hatched bars)
      if (analysisResult && analysisResult.deadChannels) {
        ctx.fillStyle = 'rgba(100, 116, 139, 0.4)';
        analysisResult.deadChannels.forEach(idx => {
          const f = freqsHz[idx] / 1e6;
          const px = scaleX(f);
          const barW = Math.max(3, pW / n);
          ctx.fillRect(px - barW / 2, pTop, barW, pH);
        });
      }

      // 4. Robust Median Baseline and Threshold Envelope
      if (analysisResult && analysisResult.median !== undefined) {
        const medY = scaleY(analysisResult.median);
        const threshY = scaleY(analysisResult.thresholdVal);

        // Robust median (dashed cyan)
        ctx.strokeStyle = '#06b6d4';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(pLeft, medY); ctx.lineTo(pRight, medY);
        ctx.stroke();

        // Threshold boundary (dashed red)
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([6, 3]);
        ctx.beginPath();
        ctx.moveTo(pLeft, threshY); ctx.lineTo(pRight, threshY);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 5. Main Spectrum Line
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const px = scaleX(freqsHz[i] / 1e6);
        const py = scaleY(intensities[i]);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Axis Titles
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '12px "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Frecuencia de Radio Observada [MHz]', pLeft + pW / 2, pBottom + 36);

      ctx.save();
      ctx.translate(pLeft - 48, pTop + pH / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText('Intensidad / Temperatura [K]', 0, 0);
      ctx.restore();

      // 6. Interactive Cursor Tooltip
      if (this.cursor && this.cursor.x >= pLeft && this.cursor.x <= pRight && this.cursor.y >= pTop && this.cursor.y <= pBottom) {
        const fracX = (this.cursor.x - pLeft) / pW;
        const curIdx = Math.min(n - 1, Math.max(0, Math.floor(fracX * n)));
        const curF = freqsHz[curIdx] / 1e6;
        const curY = intensities[curIdx];
        const isRFI = analysisResult && analysisResult.flaggedIndices && analysisResult.flaggedIndices.includes(curIdx);
        const isDead = analysisResult && analysisResult.deadChannels && analysisResult.deadChannels.includes(curIdx);

        const curPx = scaleX(curF);
        const curPy = scaleY(curY);

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(curPx, pTop); ctx.lineTo(curPx, pBottom);
        ctx.moveTo(pLeft, curPy); ctx.lineTo(pRight, curPy);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = isRFI ? '#ef4444' : isDead ? '#64748b' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(curPx, curPy, 5, 0, 2 * Math.PI);
        ctx.fill();

        // Tooltip box
        const text1 = `Canal ${curIdx}: ${curF.toFixed(3)} MHz`;
        const text2 = `Nivel: ${curY.toFixed(2)} K ${isRFI ? '[FLAG: RFI]' : isDead ? '[FLAG: MUERTO]' : '[OK]'}`;
        ctx.font = '11px monospace';
        const boxW = Math.max(ctx.measureText(text1).width, ctx.measureText(text2).width) + 20;
        let boxX = curPx + 12;
        let boxY = curPy - 35;
        if (boxX + boxW > pRight) boxX = curPx - boxW - 12;
        if (boxY < pTop) boxY = pTop + 10;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.strokeStyle = isRFI ? '#ef4444' : '#38bdf8';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, 44, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'left';
        ctx.fillText(text1, boxX + 10, boxY + 16);
        ctx.fillStyle = isRFI ? '#f87171' : isDead ? '#94a3b8' : '#38bdf8';
        ctx.fillText(text2, boxX + 10, boxY + 32);
      }
    }
  }

  window.ROVPlotter = ROVPlotter;
})(window);
