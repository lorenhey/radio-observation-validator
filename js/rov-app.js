/**
 * Radio Observation Validator (ROV) - Main Application Controller
 */

(function (window) {
  'use strict';

  class ROVApp {
    constructor() {
      this.engine = new window.ROVEngine();
      this.plotter = null;
      this.cli = null;

      this.currentObs = null;
      this.sigmaThreshold = 4.0;
      this.currentFindings = [];
      this.currentAnalysis = null;
      this.currentReadiness = null;
      this.filterCategory = 'ALL';
      this.filterSeverity = 'ALL';

      this.init();
    }

    init() {
      // 1. Initialize Plotter
      this.plotter = new window.ROVPlotter('spectrumCanvas');

      // 2. Initialize CLI
      this.cli = new window.ROVCLI('cliOutput', 'cliInput', this);

      // 3. Populate Catalog Dropdown
      this._initCatalogSelect();

      // 4. Bind UI Controls
      this._bindEvents();

      // 5. Load Default Observation (FAST 21cm Gold Standard)
      if (window.ROVCatalog && window.ROVCatalog.length > 0) {
        this.loadObservation(window.ROVCatalog[0]);
      }

      // 6. Math typesetting
      this.renderMath();
    }

    _initCatalogSelect() {
      const select = document.getElementById('catalogSelect');
      if (!select || !window.ROVCatalog) return;

      select.innerHTML = '';
      window.ROVCatalog.forEach((obs) => {
        const opt = document.createElement('option');
        opt.value = obs.id;
        opt.textContent = `${obs.name} (${obs.metadata.telescope})`;
        select.appendChild(opt);
      });

      select.addEventListener('change', (e) => {
        const found = window.ROVCatalog.find(c => c.id === e.target.value);
        if (found) this.loadObservation(found);
      });
    }

    _bindEvents() {
      // Tab switching
      const tabBtns = document.querySelectorAll('.tab-btn');
      tabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          tabBtns.forEach(b => b.classList.remove('active'));
          document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));

          btn.classList.add('active');
          const targetTab = document.getElementById(btn.dataset.tab);
          if (targetTab) {
            targetTab.classList.add('active');
            if (btn.dataset.tab === 'tab-spectrum' && this.plotter && this.currentObs) {
              setTimeout(() => {
                this.plotter.render({
                  freqsHz: this.currentObs.freqsHz,
                  intensities: this.currentObs.intensities,
                  analysisResult: this.currentAnalysis
                });
              }, 50);
            }
          }
        });
      });

      // Sigma Threshold Slider
      const slider = document.getElementById('sigmaSlider');
      const sliderVal = document.getElementById('sigmaVal');
      if (slider && sliderVal) {
        slider.addEventListener('input', (e) => {
          this.sigmaThreshold = parseFloat(e.target.value);
          sliderVal.textContent = `${this.sigmaThreshold.toFixed(1)}σ`;
          this.runValidation();
        });
      }

      // Filter Category & Severity
      const catFilter = document.getElementById('categoryFilter');
      if (catFilter) {
        catFilter.addEventListener('change', (e) => {
          this.filterCategory = e.target.value;
          this.renderFindingsTable(this.currentFindings);
        });
      }

      const sevFilter = document.getElementById('severityFilter');
      if (sevFilter) {
        sevFilter.addEventListener('change', (e) => {
          this.filterSeverity = e.target.value;
          this.renderFindingsTable(this.currentFindings);
        });
      }

      // Metadata form input changes
      const elevationInput = document.getElementById('metaElevation');
      if (elevationInput) {
        elevationInput.addEventListener('change', (e) => {
          if (this.currentObs && this.currentObs.metadata) {
            this.currentObs.metadata.elevation_deg = parseFloat(e.target.value);
            this.runValidation();
          }
        });
      }

      const intTimeInput = document.getElementById('metaIntTime');
      if (intTimeInput) {
        intTimeInput.addEventListener('change', (e) => {
          if (this.currentObs && this.currentObs.metadata) {
            this.currentObs.metadata.integration_time_s = parseFloat(e.target.value);
            this.runValidation();
          }
        });
      }

      // Sonifier Buttons
      const sonifyBtns = document.querySelectorAll('.btn-sonify');
      sonifyBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          const mode = btn.dataset.mode;
          sonifyBtns.forEach(b => b.classList.remove('playing'));
          btn.classList.add('playing');
          this.engine.playAudioDemo(mode, 5.0, () => {
            btn.classList.remove('playing');
          });
        });
      });

      const stopAudioBtn = document.getElementById('stopAudioBtn');
      if (stopAudioBtn) {
        stopAudioBtn.addEventListener('click', () => {
          this.engine.stopAudio();
          sonifyBtns.forEach(b => b.classList.remove('playing'));
        });
      }

      // Export Buttons
      const btnExportReport = document.getElementById('btnExportReport');
      if (btnExportReport) {
        btnExportReport.addEventListener('click', () => this.exportReport());
      }

      const btnExportCSV = document.getElementById('btnExportCSV');
      if (btnExportCSV) {
        btnExportCSV.addEventListener('click', () => this.exportCSV());
      }

      // File Drag & Drop
      const dropzone = document.getElementById('fileDropzone');
      const fileInput = document.getElementById('fileInput');
      if (dropzone && fileInput) {
        dropzone.addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', (e) => {
          if (e.target.files.length > 0) this.handleFileUpload(e.target.files[0]);
        });

        dropzone.addEventListener('dragover', (e) => {
          e.preventDefault();
          dropzone.classList.add('dragover');
        });
        dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
        dropzone.addEventListener('drop', (e) => {
          e.preventDefault();
          dropzone.classList.remove('dragover');
          if (e.dataTransfer.files.length > 0) this.handleFileUpload(e.dataTransfer.files[0]);
        });
      }

      // Re-run validation button
      const btnRevalidate = document.getElementById('btnRevalidate');
      if (btnRevalidate) {
        btnRevalidate.addEventListener('click', () => this.runValidation());
      }

      // Window resize handler for canvas
      window.addEventListener('resize', () => {
        if (this.plotter && this.currentObs) {
          this.plotter.render({
            freqsHz: this.currentObs.freqsHz,
            intensities: this.currentObs.intensities,
            analysisResult: this.currentAnalysis
          });
        }
      });
    }

    loadObservation(obs) {
      this.currentObs = JSON.parse(JSON.stringify(obs));
      // Ensure Float64Array for numeric buffers if converted to arrays by JSON
      if (Array.isArray(this.currentObs.freqsHz)) {
        this.currentObs.freqsHz = new Float64Array(this.currentObs.freqsHz);
      }
      if (Array.isArray(this.currentObs.intensities)) {
        this.currentObs.intensities = new Float64Array(this.currentObs.intensities);
      }

      // Sync select
      const select = document.getElementById('catalogSelect');
      if (select) select.value = obs.id;

      // Update observation info panel
      const nameEl = document.getElementById('obsName');
      if (nameEl) nameEl.textContent = obs.name;
      const descEl = document.getElementById('obsDesc');
      if (descEl) descEl.textContent = obs.description;

      // Update Metadata Fields
      const m = obs.metadata || {};
      const elId = document.getElementById('metaObsId');
      if (elId) elId.value = m.obs_id || '';
      const elTel = document.getElementById('metaTelescope');
      if (elTel) elTel.value = m.telescope || '';
      const elRec = document.getElementById('metaReceiver');
      if (elRec) elRec.value = m.receiver || '';
      const elRa = document.getElementById('metaRa');
      if (elRa) elRa.value = m.target ? (m.target.ra_deg !== undefined ? m.target.ra_deg : '') : '';
      const elDec = document.getElementById('metaDec');
      if (elDec) elDec.value = m.target ? (m.target.dec_deg !== undefined ? m.target.dec_deg : '') : '';
      const elElev = document.getElementById('metaElevation');
      if (elElev) elElev.value = m.elevation_deg !== undefined ? m.elevation_deg : '';
      const elInt = document.getElementById('metaIntTime');
      if (elInt) elInt.value = m.integration_time_s !== undefined ? m.integration_time_s : '';

      this.runValidation();
    }

    setSigmaThreshold(val) {
      this.sigmaThreshold = val;
      const slider = document.getElementById('sigmaSlider');
      const sliderVal = document.getElementById('sigmaVal');
      if (slider) slider.value = val;
      if (sliderVal) sliderVal.textContent = `${val.toFixed(1)}σ`;
      this.runValidation();
    }

    runValidation() {
      if (!this.currentObs) return null;

      // 1. Validate Metadata
      const metaFindings = this.engine.validateMetadata(this.currentObs.metadata);

      // 2. Validate Time Monotonicity & Gaps
      const timeFindings = this.engine.validateTimeSequence(this.currentObs.timesMjd);

      // 3. Validate Spectral Grid Uniformity
      const gridFindings = this.engine.validateSpectralGrid(this.currentObs.freqsHz);

      // 4. RFI, Dead Channels & Saturation Analysis
      const analysis = this.engine.analyzeRFIAndQuality(
        this.currentObs.intensities,
        this.currentObs.freqsHz,
        this.sigmaThreshold
      );

      // Combine all findings
      const allFindings = [
        ...metaFindings,
        ...timeFindings,
        ...gridFindings,
        ...analysis.findings
      ];

      // 5. Readiness Scoring & Certification
      const readiness = this.engine.calculateReadiness(allFindings);

      this.currentFindings = allFindings;
      this.currentAnalysis = analysis;
      this.currentReadiness = readiness;

      // Update UI Metrics
      this._updateMetricsUI(readiness, analysis);

      // Render Findings Table
      this.renderFindingsTable(allFindings);

      // Render Canvas Plot
      if (this.plotter) {
        this.plotter.render({
          freqsHz: this.currentObs.freqsHz,
          intensities: this.currentObs.intensities,
          analysisResult: analysis
        });
      }

      // Render raw JSON metadata preview
      const jsonPreview = document.getElementById('metadataJsonPreview');
      if (jsonPreview) {
        jsonPreview.textContent = JSON.stringify(this.currentObs.metadata, null, 2);
      }

      return { findings: allFindings, analysis, readiness };
    }

    _updateMetricsUI(readiness, analysis) {
      // Certification Badge
      const badge = document.getElementById('certBadge');
      if (badge) {
        badge.textContent = readiness.stateBadge;
        badge.className = `status-pill pill-${readiness.state.toLowerCase()}`;
      }

      // Readiness Score
      const scoreEl = document.getElementById('metricScore');
      if (scoreEl) scoreEl.textContent = `${readiness.score}%`;

      // Findings Count
      const errorsEl = document.getElementById('metricErrors');
      if (errorsEl) errorsEl.textContent = `${readiness.errorCount}`;
      const warningsEl = document.getElementById('metricWarnings');
      if (warningsEl) warningsEl.textContent = `${readiness.warningCount}`;

      // Robust Sigma (MAD)
      const sigmaEl = document.getElementById('metricSigma');
      if (sigmaEl) sigmaEl.textContent = `${analysis.robustSigma.toFixed(3)} K`;

      // Spectral Kurtosis
      const kurtEl = document.getElementById('metricKurtosis');
      if (kurtEl) {
        kurtEl.textContent = `${analysis.kurtosis.toFixed(2)}`;
        if (analysis.kurtosis > 4.0) kurtEl.classList.add('text-danger');
        else kurtEl.classList.remove('text-danger');
      }

      // RFI Percentage
      const rfiEl = document.getElementById('metricRfiPct');
      if (rfiEl) {
        rfiEl.textContent = `${analysis.rfiPercentage.toFixed(1)}% (${analysis.flaggedIndices.length} ch)`;
      }

      // Dead & Sat Channels
      const deadEl = document.getElementById('metricDeadChannels');
      if (deadEl) deadEl.textContent = `${analysis.deadChannels.length}`;
      const satEl = document.getElementById('metricSatChannels');
      if (satEl) satEl.textContent = `${analysis.satChannels.length}`;
    }

    renderFindingsTable(findings) {
      const tbody = document.getElementById('findingsTableBody');
      if (!tbody) return;

      tbody.innerHTML = '';

      const filtered = findings.filter(f => {
        const catMatch = this.filterCategory === 'ALL' || f.category === this.filterCategory;
        const sevMatch = this.filterSeverity === 'ALL' || f.severity === this.filterSeverity;
        return catMatch && sevMatch;
      });

      if (filtered.length === 0) {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td colspan="5" class="text-center py-4 text-muted">Sin hallazgos para los filtros seleccionados (Observación Conforme).</td>`;
        tbody.appendChild(tr);
        return;
      }

      filtered.forEach(f => {
        const tr = document.createElement('tr');
        const sevClass = f.severity === 'ERROR' ? 'badge-error' : (f.severity === 'WARNING' ? 'badge-warning' : 'badge-info');
        const impClass = f.impact === 'BLOCKING' ? 'badge-blocking' : (f.impact === 'LOCALIZED' ? 'badge-localized' : 'badge-informational');

        tr.innerHTML = `
          <td><span class="badge ${sevClass}">${f.severity}</span></td>
          <td><span class="badge ${impClass}">${f.impact}</span></td>
          <td><span class="category-tag">${f.category}</span></td>
          <td><strong>${f.description}</strong></td>
          <td class="text-sm text-muted">${f.rationale}</td>
        `;
        tbody.appendChild(tr);
      });
    }

    exportReport() {
      if (!this.currentObs) return;

      const report = {
        software: 'Radio Observation Validator (ROV)',
        version: '2.0.0',
        timestamp_utc: new Date().toISOString(),
        observation: {
          id: this.currentObs.id,
          name: this.currentObs.name,
          metadata: this.currentObs.metadata
        },
        metrology_summary: {
          readiness_score: this.currentReadiness.score,
          certification_status: this.currentReadiness.state,
          error_count: this.currentReadiness.errorCount,
          warning_count: this.currentReadiness.warningCount,
          sigma_threshold: this.sigmaThreshold,
          robust_sigma_k: this.currentAnalysis.robustSigma,
          spectral_kurtosis: this.currentAnalysis.kurtosis,
          rfi_percentage: this.currentAnalysis.rfiPercentage,
          rfi_flagged_channels_count: this.currentAnalysis.flaggedIndices.length,
          dead_channels_count: this.currentAnalysis.deadChannels.length,
          adc_saturated_channels_count: this.currentAnalysis.satChannels.length
        },
        audit_findings: this.currentFindings
      };

      const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rov_validation_report_${this.currentObs.metadata.obs_id || 'obs'}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    exportCSV() {
      if (!this.currentObs) return;

      let csv = 'channel_idx,freq_mhz,intensity_k,rfi_flag\n';
      const n = this.currentObs.freqsHz.length;
      const flaggedSet = new Set(this.currentAnalysis.flaggedIndices);

      for (let i = 0; i < n; i++) {
        const fMhz = (this.currentObs.freqsHz[i] / 1e6).toFixed(6);
        const y = this.currentObs.intensities[i].toFixed(4);
        const flag = flaggedSet.has(i) ? 1 : 0;
        csv += `${i},${fMhz},${y},${flag}\n`;
      }

      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `spectrum_${this.currentObs.metadata.obs_id || 'obs'}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    handleFileUpload(file) {
      const reader = new FileReader();
      const fileName = file.name.toLowerCase();

      reader.onload = (e) => {
        try {
          const content = e.target.result;
          if (fileName.endsWith('.json')) {
            const data = JSON.parse(content);
            const obs = {
              id: 'custom-uploaded-obs',
              name: file.name,
              description: 'Archivo personalizado importado por el usuario.',
              metadata: data.metadata || { obs_id: 'CUSTOM-UPLOAD', telescope: 'Custom' },
              freqsHz: new Float64Array(data.freqsHz || []),
              intensities: new Float64Array(data.intensities || []),
              timesMjd: data.timesMjd || []
            };
            this.loadObservation(obs);
          } else if (fileName.endsWith('.csv')) {
            const lines = content.trim().split('\n');
            const freqs = [];
            const ints = [];
            for (let i = 1; i < lines.length; i++) {
              const cols = lines[i].split(',');
              if (cols.length >= 2) {
                freqs.push(parseFloat(cols[0]) * 1e6);
                ints.push(parseFloat(cols[1]));
              }
            }
            const obs = {
              id: 'custom-csv-obs',
              name: file.name,
              description: 'Espectro CSV importado por el usuario.',
              metadata: { obs_id: 'CSV-OBS-01', telescope: 'Radio Telescopio' },
              freqsHz: new Float64Array(freqs),
              intensities: new Float64Array(ints),
              timesMjd: []
            };
            this.loadObservation(obs);
          }
        } catch (err) {
          alert('Error al procesar el archivo: ' + err.message);
        }
      };

      reader.readAsText(file);
    }

    renderMath() {
      if (window.renderMathInElement) {
        window.renderMathInElement(document.body, {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '$', right: '$', display: false }
          ],
          throwOnError: false
        });
      }
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.app = new ROVApp();
  });

  window.ROVApp = ROVApp;
})(window);
