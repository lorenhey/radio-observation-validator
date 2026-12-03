/**
 * Radio Observation Validator (ROV) — Web Inspector Controller
 *
 * Manages reference observations, local CSV/TSV/JSON loading, live metadata
 * sensitivity checks, findings filtering, canvas visualization and JSON/CSV export.
 */

(function (window) {
  'use strict';

  function stateSlug(state) {
    return String(state || 'UNKNOWN').toLowerCase().replace(/\s+/g, '-');
  }

  function detectUnitFromHeader(headerText, knownUnits) {
    const h = String(headerText || '').trim();
    for (let i = 0; i < knownUnits.length; i++) {
      const u = knownUnits[i];
      const re = new RegExp(`(?:^|[_\\s(\\[/])${u.pattern}(?:$|[_\\s)\\]/])`, 'i');
      if (re.test(h)) return u.canonical;
    }
    return 'UNKNOWN';
  }

  function parseDelimitedTable(text, fileName) {
    const rawLines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const nonEmpty = rawLines.filter((l) => l.trim() !== '' && !l.trim().startsWith('#'));
    if (nonEmpty.length < 2) {
      throw new Error('El archivo tabular no contiene suficientes filas de datos.');
    }

    const first = nonEmpty[0];
    const delim = first.includes('\t') ? '\t' : first.includes(';') ? ';' : ',';
    const firstCols = first.split(delim).map((c) => c.trim());
    const hasHeader = firstCols.some((c) => isNaN(Number(c)));

    let freqCol = 0;
    let powerCol = 1;
    let freqUnit = 'UNKNOWN';
    let intensityUnit = 'UNKNOWN';
    let startRow = 0;

    if (hasHeader) {
      startRow = 1;
      const lower = firstCols.map((c) => c.toLowerCase());
      const fIdx = lower.findIndex((c) => c.includes('freq') || c === 'nu' || c === 'f');
      const pIdx = lower.findIndex((c) =>
        c.includes('power') || c.includes('intens') || c.includes('temp') ||
        c.includes('flux') || c.includes('tb') || c.includes('ta') || c.includes('adu') || c === 'y'
      );
      if (fIdx >= 0) freqCol = fIdx;
      if (pIdx >= 0) powerCol = pIdx;
      else if (freqCol === 0 && firstCols.length >= 2) powerCol = 1;
      else if (freqCol === 1 && firstCols.length >= 3) powerCol = 2;

      freqUnit = detectUnitFromHeader(firstCols[freqCol], [
        { pattern: 'ghz', canonical: 'GHz' },
        { pattern: 'mhz', canonical: 'MHz' },
        { pattern: 'khz', canonical: 'kHz' },
        { pattern: 'hz', canonical: 'Hz' }
      ]);

      intensityUnit = detectUnitFromHeader(firstCols[powerCol], [
        { pattern: 'dbm', canonical: 'dBm' },
        { pattern: 'adu', canonical: 'ADU' },
        { pattern: 'counts?', canonical: 'counts' },
        { pattern: 'jy', canonical: 'Jy' },
        { pattern: 'kelvin|k', canonical: 'K' }
      ]);
    }

    const freqMult =
      freqUnit === 'GHz' ? 1e9 :
      freqUnit === 'MHz' ? 1e6 :
      freqUnit === 'kHz' ? 1e3 : 1.0;

    const freqs = [];
    const intensities = [];
    let malformedRows = 0;

    for (let i = startRow; i < nonEmpty.length; i++) {
      const cols = nonEmpty[i].split(delim).map((c) => c.trim());
      if (cols.length <= Math.max(freqCol, powerCol)) {
        malformedRows++;
        continue;
      }
      const rawF = cols[freqCol];
      const rawY = cols[powerCol];
      const fNum = rawF === '' ? NaN : Number(rawF);
      const yNum = rawY === '' ? NaN : Number(rawY);

      if (Number.isNaN(fNum) && !/^nan$/i.test(rawF)) {
        malformedRows++;
        continue;
      }

      freqs.push(Number.isFinite(fNum) ? fNum * freqMult : fNum);
      intensities.push(yNum);
    }

    return {
      id: `local-${fileName.replace(/[^a-z0-9_-]/gi, '_')}`,
      name: `Archivo local: ${fileName}`,
      description: `Tabla cargada localmente (${freqs.length} canales leídos, separador "${delim === '\t' ? 'TAB' : delim}"). Los metadatos ausentes se preservan explícitamente como UNKNOWN.`,
      metadata: {
        obs_id: fileName.replace(/\.[^.]+$/, ''),
        telescope: 'UNKNOWN',
        receiver: 'UNKNOWN',
        target: {},
        elevation_deg: undefined,
        integration_time_s: undefined,
        time_scale: 'UNKNOWN',
        freq_unit: freqUnit,
        spectral_frame: 'UNKNOWN',
        intensity_unit: intensityUnit,
        calibration_status: 'UNKNOWN',
        rest_frequency_hz: null
      },
      freqsHz: new Float64Array(freqs),
      intensities: new Float64Array(intensities),
      timesMjd: [],
      parseInfo: {
        sourceFile: fileName,
        format: delim === '\t' ? 'TSV' : 'CSV',
        malformedRows
      }
    };
  }

  class ROVApp {
    constructor() {
      this.engine = new window.ROVEngine();
      this.plotter = new window.ROVPlotter('spectrumCanvas', 'plotReadout');

      this.currentObs = null;
      this.sigmaThreshold = 4.0;
      this.currentFindings = [];
      this.currentIntegrity = null;
      this.currentTimeReport = null;
      this.currentGridReport = null;
      this.currentAnalysis = null;
      this.currentReadiness = null;

      this.filterCategory = 'ALL';
      this.filterSeverity = 'ALL';
      this.filterType = 'ALL';
      this.themeChoice = 'system';

      this._initTheme();
      this._initCatalog();
      this._bindEvents();

      if (window.ROVCatalog && window.ROVCatalog.length > 0) {
        this.loadObservation(window.ROVCatalog[0]);
      }
    }

    _initTheme() {
      let saved = 'system';
      try {
        const raw = window.localStorage.getItem('rov-theme');
        if (raw === 'system' || raw === 'dark' || raw === 'light') {
          saved = raw;
        }
      } catch (e) {
        saved = 'system';
      }

      this.setTheme(saved, false);

      const buttons = document.querySelectorAll('.theme-btn[data-theme-choice]');
      buttons.forEach((btn) => {
        btn.addEventListener('click', () => {
          this.setTheme(btn.dataset.themeChoice, true);
        });
      });

      if (window.matchMedia) {
        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        const onSystemChange = () => {
          if (this.themeChoice === 'system' && this.currentObs) {
            this._renderPlot();
          }
        };
        if (mq.addEventListener) mq.addEventListener('change', onSystemChange);
        else if (mq.addListener) mq.addListener(onSystemChange);
      }
    }

    setTheme(choice, persist = true) {
      const valid = choice === 'dark' || choice === 'light' || choice === 'system' ? choice : 'system';
      this.themeChoice = valid;
      document.documentElement.dataset.theme = valid;

      if (persist) {
        try {
          window.localStorage.setItem('rov-theme', valid);
        } catch (e) {
          // Ignore storage restrictions
        }
      }

      document.querySelectorAll('.theme-btn[data-theme-choice]').forEach((btn) => {
        btn.setAttribute('aria-pressed', btn.dataset.themeChoice === valid ? 'true' : 'false');
      });

      if (this.currentObs) {
        this._renderPlot();
      }
    }

    _initCatalog() {
      const select = document.getElementById('catalogSelect');
      if (!select || !window.ROVCatalog) return;

      select.innerHTML = '';
      window.ROVCatalog.forEach((obs) => {
        const opt = document.createElement('option');
        opt.value = obs.id;
        opt.textContent = obs.shortLabel;
        select.appendChild(opt);
      });

      select.addEventListener('change', (e) => {
        const found = window.ROVCatalog.find((c) => c.id === e.target.value);
        if (found) {
          this._clearUploadState();
          this.loadObservation(found);
        }
      });
    }

    _clearUploadState() {
      const fileInput = document.getElementById('fileInput');
      const statusEl = document.getElementById('uploadStatus');
      if (fileInput) fileInput.value = '';
      if (statusEl) statusEl.textContent = '';
    }

    _bindEvents() {
      const sigmaSlider = document.getElementById('sigmaSlider');
      const sigmaVal = document.getElementById('sigmaVal');
      if (sigmaSlider && sigmaVal) {
        sigmaSlider.addEventListener('input', (e) => {
          this.sigmaThreshold = parseFloat(e.target.value);
          sigmaVal.textContent = `${this.sigmaThreshold.toFixed(1)} σ`;
          this.runValidation();
        });
      }

      const plotModeRadios = document.querySelectorAll('input[name="plotMode"]');
      plotModeRadios.forEach((radio) => {
        radio.addEventListener('change', (e) => {
          if (e.target.checked) {
            this.plotter.setMode(e.target.value);
            this._updateLegendVisibility(e.target.value);
          }
        });
      });

      const catFilter = document.getElementById('categoryFilter');
      if (catFilter) {
        catFilter.addEventListener('change', (e) => {
          this.filterCategory = e.target.value;
          this.renderFindingsTable();
        });
      }

      const sevFilter = document.getElementById('severityFilter');
      if (sevFilter) {
        sevFilter.addEventListener('change', (e) => {
          this.filterSeverity = e.target.value;
          this.renderFindingsTable();
        });
      }

      const typeFilter = document.getElementById('typeFilter');
      if (typeFilter) {
        typeFilter.addEventListener('change', (e) => {
          this.filterType = e.target.value;
          this.renderFindingsTable();
        });
      }

      // Editable metadata fields for live rule sensitivity verification
      this._bindMetadataNumeric('metaElevation', (val) => {
        this.currentObs.metadata.elevation_deg = val;
      });
      this._bindMetadataNumeric('metaIntTime', (val) => {
        this.currentObs.metadata.integration_time_s = val;
      });
      this._bindMetadataNumeric('metaRa', (val) => {
        if (!this.currentObs.metadata.target) this.currentObs.metadata.target = {};
        this.currentObs.metadata.target.ra_deg = val;
      });
      this._bindMetadataNumeric('metaDec', (val) => {
        if (!this.currentObs.metadata.target) this.currentObs.metadata.target = {};
        this.currentObs.metadata.target.dec_deg = val;
      });

      this._bindMetadataSelect('metaFrame', 'spectral_frame');
      this._bindMetadataSelect('metaTimeScale', 'time_scale');
      this._bindMetadataSelect('metaIntensityUnit', 'intensity_unit');
      this._bindMetadataSelect('metaCalStatus', 'calibration_status');

      const btnResetObs = document.getElementById('btnResetObs');
      if (btnResetObs) {
        btnResetObs.addEventListener('click', () => {
          const select = document.getElementById('catalogSelect');
          const found = select && window.ROVCatalog.find((c) => c.id === select.value);
          if (found) {
            this._clearUploadState();
            this.loadObservation(found);
          }
        });
      }

      const btnExportReport = document.getElementById('btnExportReport');
      if (btnExportReport) {
        btnExportReport.addEventListener('click', () => this.exportManifest());
      }

      const btnExportCSV = document.getElementById('btnExportCSV');
      if (btnExportCSV) {
        btnExportCSV.addEventListener('click', () => this.exportMaskCSV());
      }

      // Local file input + drag-and-drop
      const fileInput = document.getElementById('fileInput');
      const dropzone = document.getElementById('fileDropzone');
      if (fileInput) {
        fileInput.addEventListener('change', (e) => {
          if (e.target.files && e.target.files.length > 0) {
            this.handleFileUpload(e.target.files[0]);
          }
        });
      }
      if (dropzone) {
        dropzone.addEventListener('dragover', (e) => {
          e.preventDefault();
          dropzone.classList.add('dragover');
        });
        dropzone.addEventListener('dragleave', () => {
          dropzone.classList.remove('dragover');
        });
        dropzone.addEventListener('drop', (e) => {
          e.preventDefault();
          dropzone.classList.remove('dragover');
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            this.handleFileUpload(e.dataTransfer.files[0]);
          }
        });
      }

      window.addEventListener('resize', () => {
        if (this.currentObs) this._renderPlot();
      });
    }

    _bindMetadataNumeric(elementId, setter) {
      const el = document.getElementById(elementId);
      if (!el) return;
      el.addEventListener('change', (e) => {
        if (!this.currentObs || !this.currentObs.metadata) return;
        const raw = e.target.value.trim();
        const num = raw === '' ? undefined : parseFloat(raw);
        setter(Number.isFinite(num) ? num : undefined);
        this.runValidation();
      });
    }

    _bindMetadataSelect(elementId, prop) {
      const el = document.getElementById(elementId);
      if (!el) return;
      el.addEventListener('change', (e) => {
        if (!this.currentObs || !this.currentObs.metadata) return;
        this.currentObs.metadata[prop] = e.target.value;
        this.runValidation();
      });
    }

    _updateLegendVisibility(mode) {
      const specLeg = document.getElementById('legendSpectrum');
      const timeLeg = document.getElementById('legendTime');
      if (specLeg) specLeg.hidden = mode !== 'spectrum';
      if (timeLeg) timeLeg.hidden = mode !== 'time';
    }

    loadObservation(obs) {
      const clone = {
        ...obs,
        metadata: JSON.parse(JSON.stringify(obs.metadata || {})),
        freqsHz: new Float64Array(obs.freqsHz || []),
        intensities: new Float64Array(obs.intensities || []),
        timesMjd: Array.isArray(obs.timesMjd) ? obs.timesMjd.slice() : [],
        parseInfo: obs.parseInfo ? { ...obs.parseInfo } : null
      };
      this.currentObs = clone;

      const select = document.getElementById('catalogSelect');
      if (select && window.ROVCatalog.some((c) => c.id === obs.id)) {
        select.value = obs.id;
      }

      const obsNameEl = document.getElementById('obsName');
      const obsDescEl = document.getElementById('obsDesc');
      if (obsNameEl) obsNameEl.textContent = clone.name;
      if (obsDescEl) obsDescEl.textContent = clone.description || '';

      this._syncMetadataForm(clone.metadata);
      this.runValidation();
    }

    _syncMetadataForm(m) {
      const setVal = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.value = v === undefined || v === null ? '' : String(v);
      };

      setVal('metaObsId', m.obs_id || '');
      setVal('metaTelescope', m.telescope || 'UNKNOWN');
      setVal('metaReceiver', m.receiver || 'UNKNOWN');
      setVal('metaElevation', Number.isFinite(m.elevation_deg) ? m.elevation_deg : '');
      setVal('metaIntTime', Number.isFinite(m.integration_time_s) ? m.integration_time_s : '');
      setVal('metaRa', m.target && Number.isFinite(m.target.ra_deg) ? m.target.ra_deg : '');
      setVal('metaDec', m.target && Number.isFinite(m.target.dec_deg) ? m.target.dec_deg : '');

      setVal('metaFrame', m.spectral_frame || 'UNKNOWN');
      setVal('metaTimeScale', m.time_scale || 'UNKNOWN');
      setVal('metaIntensityUnit', m.intensity_unit || 'UNKNOWN');
      setVal('metaCalStatus', m.calibration_status || 'UNKNOWN');
    }

    runValidation() {
      if (!this.currentObs) return null;

      const integrity = this.engine.validateDataIntegrity(this.currentObs);
      const metaFindings = this.engine.validateMetadata(this.currentObs.metadata);
      const timeReport = this.engine.validateTimeSequence(this.currentObs.timesMjd);
      const gridReport = this.engine.validateSpectralGrid(this.currentObs.freqsHz);
      const analysis = this.engine.analyzeRFIAndQuality(
        this.currentObs.intensities,
        this.currentObs.freqsHz,
        this.sigmaThreshold,
        this.currentObs.metadata
      );

      const allFindings = [
        ...integrity.findings,
        ...metaFindings,
        ...timeReport.findings,
        ...gridReport.findings,
        ...analysis.findings
      ];

      const readiness = this.engine.evaluateLayersAndReadiness(
        this.currentObs,
        allFindings,
        integrity,
        timeReport,
        gridReport,
        analysis
      );

      this.currentIntegrity = integrity;
      this.currentTimeReport = timeReport;
      this.currentGridReport = gridReport;
      this.currentAnalysis = analysis;
      this.currentFindings = allFindings;
      this.currentReadiness = readiness;

      this._renderSummary();
      this._renderLayerMatrix();
      this.renderFindingsTable();
      this._renderPlot();
      this._renderManifestPreview();

      return { findings: allFindings, analysis, readiness };
    }

    _renderSummary() {
      const r = this.currentReadiness;
      const a = this.currentAnalysis;
      const t = this.currentTimeReport;
      const g = this.currentGridReport;
      const integ = this.currentIntegrity;
      const m = this.currentObs.metadata || {};

      const stateEl = document.getElementById('verdictState');
      if (stateEl) {
        stateEl.textContent = r.overallState;
        stateEl.className = `state-label state-${stateSlug(r.overallState)}`;
      }
      const summaryEl = document.getElementById('verdictSummary');
      if (summaryEl) summaryEl.textContent = r.summary;

      const setTxt = (id, text) => {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
      };

      const unitStr = m.intensity_unit && m.intensity_unit !== 'UNKNOWN' ? m.intensity_unit : 'UNKNOWN';
      setTxt('statFindings', `${r.errorCount} err / ${r.warningCount} warn / ${r.infoCount} info`);
      setTxt(
        'statUsable',
        integ.channelCount > 0
          ? `${a.usableChannelCount} / ${integ.channelCount} (${a.usablePercentage.toFixed(1)} %)`
          : 'NOT EVALUABLE'
      );
      setTxt(
        'statSigma',
        Number.isFinite(a.robustSigma)
          ? `${a.robustSigma.toFixed(3)} ${unitStr === 'UNKNOWN' ? 'u.a.' : unitStr}`
          : 'NOT EVALUABLE'
      );
      setTxt('statKurtosis', Number.isFinite(a.kurtosis) ? a.kurtosis.toFixed(2) : 'NOT EVALUABLE');
      setTxt('statRfi', `${a.flaggedIndices.length} ch (${a.rfiPercentage.toFixed(1)} %)`);
      setTxt('statHardware', `${a.deadChannels.length} muertos / ${a.satChannels.length} sat. ADC / ${integ.nanInfIntensityCount} NaN`);
      setTxt(
        'statGrid',
        g.evaluable && Number.isFinite(g.medianDfHz)
          ? `Δν = ${(g.medianDfHz / 1e3).toFixed(3)} kHz (${g.stepAnomalies.length} anom.)`
          : 'NOT EVALUABLE'
      );
      setTxt(
        'statTime',
        t.evaluable && Number.isFinite(t.medianDtSec)
          ? `Δt = ${t.medianDtSec.toFixed(2)} s (MAD ${t.madDtSec.toFixed(3)} s, ${t.gapIndices.length} huecos)`
          : 'NOT EVALUABLE'
      );
    }

    _renderLayerMatrix() {
      const tbody = document.getElementById('layerMatrixBody');
      if (!tbody || !this.currentReadiness) return;
      tbody.innerHTML = '';

      this.currentReadiness.layers.forEach((layer) => {
        const tr = document.createElement('tr');
        const tdLabel = document.createElement('td');
        tdLabel.textContent = layer.label;

        const tdStatus = document.createElement('td');
        tdStatus.className = 'col-status';
        const span = document.createElement('span');
        span.className = `state-inline state-${stateSlug(layer.status)}`;
        span.textContent = layer.status;
        tdStatus.appendChild(span);

        tr.appendChild(tdLabel);
        tr.appendChild(tdStatus);
        tbody.appendChild(tr);
      });
    }

    renderFindingsTable() {
      const tbody = document.getElementById('findingsTableBody');
      const countEl = document.getElementById('findingsCount');
      if (!tbody) return;

      const filtered = this.currentFindings.filter((f) => {
        const catOk = this.filterCategory === 'ALL' || f.category === this.filterCategory;
        const sevOk = this.filterSeverity === 'ALL' || f.severity === this.filterSeverity;
        const typeOk = this.filterType === 'ALL' || f.finding_type === this.filterType;
        return catOk && sevOk && typeOk;
      });

      if (countEl) {
        countEl.textContent = `Mostrando ${filtered.length} de ${this.currentFindings.length} hallazgos`;
      }

      tbody.innerHTML = '';
      if (filtered.length === 0) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 6;
        td.className = 'empty-row';
        td.textContent = this.currentFindings.length === 0
          ? 'Sin hallazgos registrados para el perfil actual.'
          : 'Ningún hallazgo coincide con los filtros activos.';
        tr.appendChild(td);
        tbody.appendChild(tr);
        return;
      }

      filtered.forEach((f) => {
        const tr = document.createElement('tr');

        const tdSev = document.createElement('td');
        tdSev.className = `mono sev-${f.severity.toLowerCase()}`;
        tdSev.textContent = f.severity;

        const tdType = document.createElement('td');
        tdType.className = 'mono';
        tdType.textContent = f.finding_type;

        const tdImpact = document.createElement('td');
        tdImpact.className = 'mono';
        tdImpact.textContent = f.impact;

        const tdCat = document.createElement('td');
        tdCat.className = 'mono';
        tdCat.textContent = f.category;

        const tdDesc = document.createElement('td');
        const strong = document.createElement('strong');
        strong.textContent = f.description;
        tdDesc.appendChild(strong);
        if (f.id) {
          const code = document.createElement('div');
          code.className = 'finding-id';
          code.textContent = f.id;
          tdDesc.appendChild(code);
        }

        const tdRat = document.createElement('td');
        tdRat.className = 'rationale-cell';
        tdRat.textContent = f.rationale;

        tr.appendChild(tdSev);
        tr.appendChild(tdType);
        tr.appendChild(tdImpact);
        tr.appendChild(tdCat);
        tr.appendChild(tdDesc);
        tr.appendChild(tdRat);
        tbody.appendChild(tr);
      });
    }

    _renderPlot() {
      this.plotter.render({
        freqsHz: this.currentObs.freqsHz,
        intensities: this.currentObs.intensities,
        analysisResult: this.currentAnalysis,
        timeReport: this.currentTimeReport,
        metadata: this.currentObs.metadata
      });
    }

    _buildManifestObject() {
      return {
        schema: 'rov-observation-manifest/1.0',
        validator: 'radio-observation-validator',
        validator_version: '2.0.0',
        rule_profile: 'single_dish_web_inspector',
        generated_utc: new Date().toISOString(),
        scientific_readiness: this.currentReadiness.overallState,
        readiness_summary: this.currentReadiness.summary,
        layer_status: Object.fromEntries(
          this.currentReadiness.layers.map((l) => [l.key, l.status])
        ),
        observation: {
          id: this.currentObs.id,
          name: this.currentObs.name,
          metadata: this.currentObs.metadata
        },
        statistics: {
          channels_total: this.currentIntegrity.channelCount,
          channels_usable: this.currentAnalysis.usableChannelCount,
          channels_usable_pct: Number(this.currentAnalysis.usablePercentage.toFixed(2)),
          rfi_sigma_threshold: this.sigmaThreshold,
          local_baseline_window_channels: this.currentAnalysis.localWindowChannels,
          robust_sigma_residual: Number.isFinite(this.currentAnalysis.robustSigma)
            ? Number(this.currentAnalysis.robustSigma.toFixed(6))
            : null,
          residual_excess_kurtosis: Number.isFinite(this.currentAnalysis.kurtosis)
            ? Number(this.currentAnalysis.kurtosis.toFixed(4))
            : null,
          rfi_flagged_channels: this.currentAnalysis.flaggedIndices.length,
          dead_channels: this.currentAnalysis.deadChannels.length,
          adc_saturated_channels: this.currentAnalysis.satChannels.length,
          non_finite_intensities: this.currentIntegrity.nanInfIntensityCount,
          median_df_hz: Number.isFinite(this.currentGridReport.medianDfHz)
            ? Number(this.currentGridReport.medianDfHz.toFixed(3))
            : null,
          median_dt_s: Number.isFinite(this.currentTimeReport.medianDtSec)
            ? Number(this.currentTimeReport.medianDtSec.toFixed(4))
            : null
        },
        findings: this.currentFindings
      };
    }

    _renderManifestPreview() {
      const pre = document.getElementById('metadataJsonPreview');
      if (pre) {
        pre.textContent = JSON.stringify(this._buildManifestObject(), null, 2);
      }
    }

    exportManifest() {
      if (!this.currentObs) return;
      const manifest = this._buildManifestObject();
      const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rov_manifest_${this.currentObs.metadata.obs_id || 'obs'}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    exportMaskCSV() {
      if (!this.currentObs) return;
      const n = this.currentIntegrity.channelCount;
      const rfiSet = new Set(this.currentAnalysis.flaggedIndices);
      const deadSet = new Set(this.currentAnalysis.deadChannels);
      const satSet = new Set(this.currentAnalysis.satChannels);
      const nanSet = new Set(this.currentIntegrity.nonFiniteIndices);

      const lines = ['channel_idx,frequency_hz,intensity,rfi_flag,dead_flag,adc_sat_flag,non_finite_flag,usable'];
      for (let i = 0; i < n; i++) {
        const f = this.currentObs.freqsHz[i];
        const y = this.currentObs.intensities[i];
        const rfi = rfiSet.has(i) ? 1 : 0;
        const dead = deadSet.has(i) ? 1 : 0;
        const sat = satSet.has(i) ? 1 : 0;
        const nf = nanSet.has(i) ? 1 : 0;
        const usable = (rfi || dead || sat || nf) ? 0 : 1;
        lines.push(`${i},${Number.isFinite(f) ? f.toFixed(3) : 'NaN'},${Number.isFinite(y) ? y.toFixed(6) : 'NaN'},${rfi},${dead},${sat},${nf},${usable}`);
      }

      const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rov_mask_${this.currentObs.metadata.obs_id || 'obs'}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    handleFileUpload(file) {
      const statusEl = document.getElementById('uploadStatus');
      const reader = new FileReader();
      const lowerName = file.name.toLowerCase();

      reader.onload = (e) => {
        try {
          const content = String(e.target.result || '');
          let obs;
          if (lowerName.endsWith('.json')) {
            const parsed = JSON.parse(content);
            const rawMeta = parsed.metadata || (parsed.observation && parsed.observation.metadata) || {};
            obs = {
              id: `local-${file.name}`,
              name: `Archivo JSON: ${file.name}`,
              description: 'Observación JSON cargada localmente sin modificación de muestras.',
              metadata: {
                obs_id: rawMeta.obs_id || file.name.replace(/\.json$/i, ''),
                telescope: rawMeta.telescope || 'UNKNOWN',
                receiver: rawMeta.receiver || 'UNKNOWN',
                target: rawMeta.target || {},
                elevation_deg: rawMeta.elevation_deg,
                integration_time_s: rawMeta.integration_time_s,
                time_scale: rawMeta.time_scale || 'UNKNOWN',
                freq_unit: rawMeta.freq_unit || 'UNKNOWN',
                spectral_frame: rawMeta.spectral_frame || 'UNKNOWN',
                intensity_unit: rawMeta.intensity_unit || 'UNKNOWN',
                calibration_status: rawMeta.calibration_status || 'UNKNOWN',
                rest_frequency_hz: rawMeta.rest_frequency_hz ?? null
              },
              freqsHz: new Float64Array(parsed.freqsHz || []),
              intensities: new Float64Array(parsed.intensities || []),
              timesMjd: Array.isArray(parsed.timesMjd) ? parsed.timesMjd : [],
              parseInfo: { sourceFile: file.name, format: 'JSON', malformedRows: 0 }
            };
          } else if (lowerName.endsWith('.csv') || lowerName.endsWith('.tsv') || lowerName.endsWith('.txt')) {
            obs = parseDelimitedTable(content, file.name);
          } else {
            throw new Error('Formato no soportado en el inspector web. Use .csv, .tsv, .txt o .json (para FITS/SDFITS utilice la CLI "rov validate").');
          }

          if (statusEl) {
            statusEl.textContent = `Cargado: ${file.name} (${obs.freqsHz.length} canales).`;
          }
          this.loadObservation(obs);
        } catch (err) {
          if (statusEl) {
            statusEl.textContent = `Error al leer ${file.name}: ${err.message}`;
          }
        }
      };

      reader.readAsText(file);
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.app = new ROVApp();
  });

  window.ROVApp = ROVApp;
})(window);
