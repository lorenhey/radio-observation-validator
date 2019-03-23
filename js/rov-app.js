/**
 * Radio Observation Validator (ROV) — Web Inspector Controller
 *
 * Manages reference observations, local CSV/TSV/JSON loading, live metadata
 * sensitivity checks, findings filtering, canvas visualization and JSON/CSV export.
 */

(function (window) {
  'use strict';

  const I18N = {
    es: {
      page_title: 'radio-observation-validator — Inspector metrológico de radioastronomía',
      header_lead: 'Inspector técnico y metrológico para observaciones radioastronómicas single-dish',
      aria_lang: 'Idioma de interfaz',
      aria_theme: 'Tema de interfaz',
      aria_sidebar: 'Controles de observación y estado por capa',
      aria_sections: 'Secciones de la hoja de inspección',
      aria_canvas: 'Gráfico de inspección espectral y temporal',
      theme_system: 'Sistema',
      theme_dark: 'Oscuro',
      theme_light: 'Claro',
      btn_export_json: 'Exportar manifiesto JSON',
      btn_export_csv: 'Exportar máscara CSV',
      side_obs: 'Observación',
      label_catalog: 'Caso de referencia',
      btn_reset: 'Restaurar caso',
      side_upload: 'Cargar archivo local',
      dropzone_label: 'Arrastre un CSV, TSV o JSON o elija desde disco:',
      btn_choose_file: 'Elegir archivo…',
      upload_hint: 'Procesamiento local en navegador. Para FITS/SDFITS utilice la CLI <code>rov validate</code>.',
      side_rfi: 'Parámetro de perfil RFI',
      label_sigma: 'Umbral sobre base local (k·σ<sub>rob</sub>)',
      sigma_hint: 'Se evalúa el residuo respecto de mediana móvil local para no marcar líneas astronómicas anchas como RFI.',
      side_layers: 'Estado por capa',
      th_layer: 'Capa',
      th_status: 'Estado',
      side_sections: 'Secciones',
      nav_1: '1. Dictamen y estadísticas',
      nav_2: '2. Perfil espectral y tiempo',
      nav_3: '3. Hallazgos de auditoría',
      nav_4: '4. Cabecera y manifiesto',
      nav_5: '5. CLI Python y criterios',
      loading_obs: 'Cargando observación…',
      verdict_caption: 'Preparación científica',
      stat_findings: 'Hallazgos',
      stat_usable: 'Canales utilizables',
      stat_sigma: 'Dispersión robusta (σ<sub>rob</sub>)',
      stat_kurtosis: 'Exceso de curtosis (K)',
      stat_rfi: 'RFI estrecha marcada',
      stat_hardware: 'Integridad de hardware / datos',
      stat_grid: 'Grilla espectral',
      stat_time: 'Secuencia temporal',
      plot_heading: 'Inspección gráfica',
      plot_mode_legend: 'Vista gráfica',
      plot_mode_spectrum: 'Perfil espectral y máscara RFI',
      plot_mode_time: 'Intervalos temporales (Δt<sub>i</sub>)',
      plot_init: 'Inicializando gráfico…',
      leg_observed: 'Espectro observado',
      leg_baseline: 'Mediana móvil local',
      leg_thresh: 'Umbral base + k·σ<sub>rob</sub>',
      leg_rest: 'Frecuencia de reposo ν<sub>0</sub>',
      leg_rfi: 'RFI marcada',
      leg_sat: 'Saturación ADC',
      leg_dead: 'Canal muerto',
      leg_dt: 'Intervalo nominal Δt<sub>i</sub>',
      leg_dt_med: 'Mediana Δt',
      leg_dt_lim: 'Límite hueco (1.5 × Δt<sub>med</sub>)',
      leg_dt_gap: 'Hueco temporal',
      leg_dt_back: 'Retroceso / duplicado',
      findings_heading: 'Hallazgos de auditoría',
      filter_cat: 'Categoría',
      filter_sev: 'Severidad',
      filter_type: 'Evidencia',
      opt_all: 'Todas',
      th_sev: 'Severidad',
      th_type: 'Evidencia',
      th_impact: 'Impacto',
      th_cat: 'Categoría',
      th_finding: 'Hallazgo',
      th_rationale: 'Fundamento metrológico',
      meta_heading: 'Auditoría de cabecera y sensibilidad de reglas',
      meta_note: 'Los campos editables permiten verificar cómo responden las reglas metrológicas ante valores faltantes (<code>UNKNOWN</code>), fuera de dominio o inconsistentes.',
      meta_legend: 'Identificación, apuntamiento y unidades declaradas',
      meta_telescope: 'Telescopio',
      meta_receiver: 'Receptor',
      meta_elevation: 'Elevación local (°)',
      meta_ra: 'Ascensión Recta RA (°)',
      meta_dec: 'Declinación Dec (°)',
      meta_int_time: 'Integración τ (s)',
      meta_frame: 'Marco espectral',
      meta_time_scale: 'Escala temporal',
      meta_intensity_unit: 'Unidad de intensidad',
      meta_cal_status: 'Nivel de calibración',
      manifest_summary: 'Ver manifiesto de observación completo (JSON)',
      cli_heading: 'Uso de la herramienta CLI en Python y criterios de evaluación',
      cli_intro: 'El inspector web opera exclusivamente en el navegador sobre tablas CSV/TSV y archivos JSON. Para validar archivos <strong>FITS / SDFITS</strong> reales (con verificación de HDUs, tablas binarias y hashes SHA-256) utilice el paquete Python <code>radio-observation-validator</code>:',
      cli_snippet: 'pip install radio-observation-validator\n\n# Auditar una observación SDFITS, FITS o CSV\nrov validate observacion.sdfits\n\n# Ejecutar demostración con fallos sintéticos controlados (hueco temporal y canales muertos)\nrov demo',
      criteria_heading: 'Criterios metrológicos aplicados',
      crit_1_dt: 'Residuo sobre mediana móvil local y dispersión robusta (σ<sub>rob</sub>)',
      crit_1_dd: 'Para cada canal <em>i</em> se estima una línea base local <em>b<sub>i</sub></em> mediante mediana móvil sobre una ventana impar acotada de canales finitos no nulos. Sobre el residuo <em>r<sub>i</sub> = y<sub>i</sub> − b<sub>i</sub></em> se calcula MAD = median(|<em>r<sub>i</sub></em> − median(<em>r</em>)|) y σ<sub>rob</sub> = 1.4826 × MAD. Un canal se marca como candidato a RFI estrecha cuando <em>r<sub>i</sub></em> &gt; <em>k</em> · σ<sub>rob</sub>. Este enfoque evita marcar erróneamente líneas espectrales astronómicas anchas (como H I 21 cm) como interferencia.',
      crit_2_dt: 'Exceso de curtosis de residuos (K)',
      crit_2_dd: 'Se computa <em>K = M<sub>4</sub> / M<sub>2</sub><sup>2</sup> − 3</em> sobre los residuos espectrales. Para ruido térmico gaussiano ideal <em>K ≈ 0</em>; valores <em>K &gt; 4.0</em> indican colas pesadas compatibles con portadoras impulsivas o recortes no lineales.',
      crit_3_dt: 'Estados sin puntaje porcentual arbitrario',
      crit_3_dd: 'El dictamen separa validez de archivo, integridad de datos, metadatos, instrumento, tiempo, grilla espectral, calibración y RFI en estados discretos: <code>PASS</code>, <code>PASS WITH WARNINGS</code>, <code>PARTIALLY USABLE</code>, <code>FAIL</code>, <code>UNKNOWN</code> y <code>NOT EVALUABLE</code>. Si un metadato falta (marco espectral, unidad o escala temporal), se informa explícitamente como <code>UNKNOWN</code> sin sustituirlo.',
      footer_license: '<strong>radio-observation-validator</strong> · Código fuente y documentación propia dedicados al dominio público bajo <a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noopener">CC0 1.0 Universal</a> (<a href="LICENSE">texto legal en LICENSE</a>). Las dependencias externas de Python (Astropy, NumPy, SciPy, Pandas, Pydantic, PySide6, pyqtgraph, Typer, Rich) conservan sus licencias originales.',
      footer_repo: 'Repositorio GitHub'
    },
    en: {
      page_title: 'radio-observation-validator — Radio Astronomy Metrology Inspector',
      header_lead: 'Technical metrology inspector for single-dish radio astronomy observations',
      aria_lang: 'Interface language',
      aria_theme: 'Interface theme',
      aria_sidebar: 'Observation controls and per-layer status',
      aria_sections: 'Inspection sheet sections',
      aria_canvas: 'Spectral and temporal inspection plot',
      theme_system: 'System',
      theme_dark: 'Dark',
      theme_light: 'Light',
      btn_export_json: 'Export JSON manifest',
      btn_export_csv: 'Export CSV mask',
      side_obs: 'Observation',
      label_catalog: 'Reference case',
      btn_reset: 'Reset case',
      side_upload: 'Load local file',
      dropzone_label: 'Drop a CSV, TSV, or JSON file or choose from disk:',
      btn_choose_file: 'Choose file…',
      upload_hint: 'Processed locally in the browser. For FITS/SDFITS files, use the CLI <code>rov validate</code>.',
      side_rfi: 'RFI profile parameter',
      label_sigma: 'Local baseline threshold (k·σ<sub>rob</sub>)',
      sigma_hint: 'Residuals are evaluated against a local rolling median so broad astronomical lines are not flagged as RFI.',
      side_layers: 'Status by layer',
      th_layer: 'Layer',
      th_status: 'Status',
      side_sections: 'Sections',
      nav_1: '1. Verdict & statistics',
      nav_2: '2. Spectral & time profile',
      nav_3: '3. Audit findings',
      nav_4: '4. Header & manifest',
      nav_5: '5. Python CLI & criteria',
      loading_obs: 'Loading observation…',
      verdict_caption: 'Scientific readiness',
      stat_findings: 'Findings',
      stat_usable: 'Usable channels',
      stat_sigma: 'Robust dispersion (σ<sub>rob</sub>)',
      stat_kurtosis: 'Excess kurtosis (K)',
      stat_rfi: 'Flagged narrowband RFI',
      stat_hardware: 'Hardware / data integrity',
      stat_grid: 'Spectral grid',
      stat_time: 'Time sequence',
      plot_heading: 'Graphical inspection',
      plot_mode_legend: 'Plot view',
      plot_mode_spectrum: 'Spectral profile & RFI mask',
      plot_mode_time: 'Time intervals (Δt<sub>i</sub>)',
      plot_init: 'Initializing plot…',
      leg_observed: 'Observed spectrum',
      leg_baseline: 'Local rolling median',
      leg_thresh: 'Threshold baseline + k·σ<sub>rob</sub>',
      leg_rest: 'Rest frequency ν<sub>0</sub>',
      leg_rfi: 'Flagged RFI',
      leg_sat: 'ADC saturation',
      leg_dead: 'Dead channel',
      leg_dt: 'Nominal interval Δt<sub>i</sub>',
      leg_dt_med: 'Median Δt',
      leg_dt_lim: 'Gap limit (1.5 × Δt<sub>med</sub>)',
      leg_dt_gap: 'Time gap',
      leg_dt_back: 'Backward / duplicate',
      findings_heading: 'Audit findings',
      filter_cat: 'Category',
      filter_sev: 'Severity',
      filter_type: 'Evidence',
      opt_all: 'All',
      th_sev: 'Severity',
      th_type: 'Evidence',
      th_impact: 'Impact',
      th_cat: 'Category',
      th_finding: 'Finding',
      th_rationale: 'Metrological rationale',
      meta_heading: 'Header audit & rule sensitivity',
      meta_note: 'Editable fields let you verify how metrological rules respond to missing (<code>UNKNOWN</code>), out-of-range, or inconsistent values.',
      meta_legend: 'Identification, pointing, and declared units',
      meta_telescope: 'Telescope',
      meta_receiver: 'Receiver',
      meta_elevation: 'Local elevation (°)',
      meta_ra: 'Right Ascension RA (°)',
      meta_dec: 'Declination Dec (°)',
      meta_int_time: 'Integration τ (s)',
      meta_frame: 'Spectral frame',
      meta_time_scale: 'Time scale',
      meta_intensity_unit: 'Intensity unit',
      meta_cal_status: 'Calibration level',
      manifest_summary: 'View full observation manifest (JSON)',
      cli_heading: 'Python CLI usage & evaluation criteria',
      cli_intro: 'The web inspector operates locally in the browser on CSV/TSV tables and JSON files. To validate real <strong>FITS / SDFITS</strong> files (checking HDUs, binary tables, and SHA-256 hashes), use the <code>radio-observation-validator</code> Python package:',
      cli_snippet: 'pip install radio-observation-validator\n\n# Audit an SDFITS, FITS, or CSV observation\nrov validate observation.sdfits\n\n# Run demo with controlled synthetic faults (time gap and dead channels)\nrov demo',
      criteria_heading: 'Applied metrological criteria',
      crit_1_dt: 'Local rolling-median residual and robust dispersion (σ<sub>rob</sub>)',
      crit_1_dd: 'For each channel <em>i</em>, a local baseline <em>b<sub>i</sub></em> is estimated via rolling median over a bounded odd window of finite non-zero channels. From the residual <em>r<sub>i</sub> = y<sub>i</sub> − b<sub>i</sub></em>, MAD = median(|<em>r<sub>i</sub></em> − median(<em>r</em>)|) and σ<sub>rob</sub> = 1.4826 × MAD are computed. A channel is flagged as narrowband RFI when <em>r<sub>i</sub></em> &gt; <em>k</em> · σ<sub>rob</sub>. This prevents broad astronomical lines (such as H I 21 cm) from being misclassified as interference.',
      crit_2_dt: 'Residual excess kurtosis (K)',
      crit_2_dd: 'Computed as <em>K = M<sub>4</sub> / M<sub>2</sub><sup>2</sup> − 3</em> on spectral residuals. For ideal Gaussian thermal noise <em>K ≈ 0</em>; values <em>K &gt; 4.0</em> indicate heavy tails consistent with impulsive carriers or nonlinear clipping.',
      crit_3_dt: 'Discrete states without arbitrary percentage scores',
      crit_3_dd: 'The verdict separates file validity, data integrity, metadata, instrument, time, spectral grid, calibration, and RFI into discrete states: <code>PASS</code>, <code>PASS WITH WARNINGS</code>, <code>PARTIALLY USABLE</code>, <code>FAIL</code>, <code>UNKNOWN</code>, and <code>NOT EVALUABLE</code>. Missing metadata (spectral frame, unit, or time scale) is reported explicitly as <code>UNKNOWN</code> without silent substitution.',
      footer_license: '<strong>radio-observation-validator</strong> · Original source code and documentation dedicated to the public domain under <a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noopener">CC0 1.0 Universal</a> (<a href="LICENSE">legal text in LICENSE</a>). External Python dependencies (Astropy, NumPy, SciPy, Pandas, Pydantic, PySide6, pyqtgraph, Typer, Rich) retain their original licenses.',
      footer_repo: 'GitHub Repository'
    }
  };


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
      this.lang = 'es';

      this._initLanguage();
      this._initTheme();
      this._initCatalog();
      this._bindEvents();

      if (window.ROVCatalog && window.ROVCatalog.length > 0) {
        this.loadObservation(window.ROVCatalog[0]);
      }
    }

    _initLanguage() {
      let saved = 'es';
      try {
        const raw = window.localStorage.getItem('rov-lang');
        if (raw === 'es' || raw === 'en') saved = raw;
      } catch (e) {
        saved = 'es';
      }
      this.setLanguage(saved, false);

      document.querySelectorAll('.lang-btn[data-lang-choice]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.setLanguage(btn.dataset.langChoice, true);
        });
      });
    }

    setLanguage(choice, persist = true) {
      const valid = choice === 'en' ? 'en' : 'es';
      this.lang = valid;
      document.documentElement.lang = valid;
      this.engine.setLanguage(valid);
      this.plotter.setLanguage(valid);

      if (persist) {
        try {
          window.localStorage.setItem('rov-lang', valid);
        } catch (e) {
          // Ignore storage restrictions
        }
      }

      document.querySelectorAll('.lang-btn[data-lang-choice]').forEach((btn) => {
        btn.setAttribute('aria-pressed', btn.dataset.langChoice === valid ? 'true' : 'false');
      });

      const dict = I18N[valid] || I18N.es;
      document.title = dict.page_title;

      document.querySelectorAll('[data-i18n]').forEach((el) => {
        const k = el.getAttribute('data-i18n');
        if (dict[k] !== undefined) el.textContent = dict[k];
      });
      document.querySelectorAll('[data-i18n-html]').forEach((el) => {
        const k = el.getAttribute('data-i18n-html');
        if (dict[k] !== undefined) el.innerHTML = dict[k];
      });
      document.querySelectorAll('[data-i18n-aria]').forEach((el) => {
        const k = el.getAttribute('data-i18n-aria');
        if (dict[k] !== undefined) el.setAttribute('aria-label', dict[k]);
      });

      this._refreshCatalogLabels();
      if (this.currentObs) {
        this._syncObsHeaderText();
        this.runValidation();
      }
    }

    _refreshCatalogLabels() {
      const select = document.getElementById('catalogSelect');
      if (!select || !window.ROVCatalog) return;
      Array.from(select.options).forEach((opt) => {
        const found = window.ROVCatalog.find((c) => c.id === opt.value);
        if (found) {
          opt.textContent = this.lang === 'en' ? (found.shortLabel_en || found.shortLabel) : found.shortLabel;
        }
      });
    }

    _syncObsHeaderText() {
      if (!this.currentObs) return;
      const obsNameEl = document.getElementById('obsName');
      const obsDescEl = document.getElementById('obsDesc');
      const isEn = this.lang === 'en';
      if (obsNameEl) obsNameEl.textContent = isEn ? (this.currentObs.name_en || this.currentObs.name) : this.currentObs.name;
      if (obsDescEl) obsDescEl.textContent = isEn ? (this.currentObs.description_en || this.currentObs.description || '') : (this.currentObs.description || '');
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
        opt.textContent = this.lang === 'en' ? (obs.shortLabel_en || obs.shortLabel) : obs.shortLabel;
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

      this._syncObsHeaderText();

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
          ? `${a.robustSigma.toFixed(3)} ${unitStr === 'UNKNOWN' ? (this.lang === 'en' ? 'a.u.' : 'u.a.') : unitStr}`
          : 'NOT EVALUABLE'
      );
      setTxt('statKurtosis', Number.isFinite(a.kurtosis) ? a.kurtosis.toFixed(2) : 'NOT EVALUABLE');
      setTxt('statRfi', `${a.flaggedIndices.length} ch (${a.rfiPercentage.toFixed(1)} %)`);
      setTxt('statHardware', this.lang === 'en' ? `${a.deadChannels.length} dead / ${a.satChannels.length} ADC sat. / ${integ.nanInfIntensityCount} NaN` : `${a.deadChannels.length} muertos / ${a.satChannels.length} sat. ADC / ${integ.nanInfIntensityCount} NaN`);
      setTxt(
        'statGrid',
        g.evaluable && Number.isFinite(g.medianDfHz)
          ? `Δν = ${(g.medianDfHz / 1e3).toFixed(3)} kHz (${g.stepAnomalies.length} anom.)`
          : 'NOT EVALUABLE'
      );
      setTxt(
        'statTime',
        t.evaluable && Number.isFinite(t.medianDtSec)
          ? this.lang === 'en' ? `Δt = ${t.medianDtSec.toFixed(2)} s (MAD ${t.madDtSec.toFixed(3)} s, ${t.gapIndices.length} gaps)` : `Δt = ${t.medianDtSec.toFixed(2)} s (MAD ${t.madDtSec.toFixed(3)} s, ${t.gapIndices.length} huecos)`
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
        countEl.textContent = this.lang === 'en' ? `Showing ${filtered.length} of ${this.currentFindings.length} findings` : `Mostrando ${filtered.length} de ${this.currentFindings.length} hallazgos`;
      }

      tbody.innerHTML = '';
      if (filtered.length === 0) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 6;
        td.className = 'empty-row';
        td.textContent = this.currentFindings.length === 0
          ? (this.lang === 'en' ? 'No findings recorded for the current profile.' : 'Sin hallazgos registrados para el perfil actual.')
          : (this.lang === 'en' ? 'No findings match the active filters.' : 'Ningún hallazgo coincide con los filtros activos.');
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
            statusEl.textContent = this.lang === 'en' ? `Loaded: ${file.name} (${obs.freqsHz.length} channels).` : `Cargado: ${file.name} (${obs.freqsHz.length} canales).`;
          }
          this.loadObservation(obs);
        } catch (err) {
          if (statusEl) {
            statusEl.textContent = this.lang === 'en' ? `Error reading ${file.name}: ${err.message}` : `Error al leer ${file.name}: ${err.message}`;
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
