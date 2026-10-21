/**
 * Radio Observation Validator (ROV) - Interactive In-Browser CLI Shell
 */

(function (window) {
  'use strict';

  class ROVCLI {
    constructor(outputId, inputId, app) {
      this.outputEl = document.getElementById(outputId);
      this.inputEl = document.getElementById(inputId);
      this.app = app;
      this.history = [];
      this.historyIndex = -1;

      this._init();
    }

    _init() {
      if (!this.inputEl) return;

      this.inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const cmd = this.inputEl.value.trim();
          if (cmd) {
            this.history.push(cmd);
            this.historyIndex = this.history.length;
            this.execute(cmd);
          }
          this.inputEl.value = '';
        } else if (e.key === 'ArrowUp') {
          if (this.historyIndex > 0) {
            this.historyIndex--;
            this.inputEl.value = this.history[this.historyIndex];
          }
          e.preventDefault();
        } else if (e.key === 'ArrowDown') {
          if (this.historyIndex < this.history.length - 1) {
            this.historyIndex++;
            this.inputEl.value = this.history[this.historyIndex];
          } else {
            this.historyIndex = this.history.length;
            this.inputEl.value = '';
          }
          e.preventDefault();
        }
      });

      this.println('Radio Observation Validator (ROV) v2.0.0 CLI Initialized.');
      this.println('Escriba "help" para ver la lista de comandos disponibles.\n');
    }

    println(text, className = '') {
      if (!this.outputEl) return;
      const div = document.createElement('div');
      div.className = `cli-line ${className}`;
      div.textContent = text;
      this.outputEl.appendChild(div);
      this.outputEl.scrollTop = this.outputEl.scrollHeight;
    }

    clear() {
      if (this.outputEl) this.outputEl.innerHTML = '';
    }

    execute(cmdStr) {
      this.println(`rov:~$ ${cmdStr}`, 'cli-prompt-line');
      const parts = cmdStr.trim().split(/\s+/);
      const cmd = parts[0].toLowerCase();
      const args = parts.slice(1);

      switch (cmd) {
        case 'help':
          this.println('Comandos disponibles en ROV CLI:');
          this.println('  help                   Muestra esta ayuda');
          this.println('  catalog                Lista observaciones del catálogo benchmark');
          this.println('  load <id>              Carga una observación (ej: load fast-21cm-hi)');
          this.println('  validate               Ejecuta auditoría metrológica y RFI completa');
          this.println('  threshold <k>          Ajusta umbral sigma de RFI (ej: threshold 3.5)');
          this.println('  kurtosis               Calcula exceso de Kurtosis espectral');
          this.println('  sonify <modo>          Sintetiza audio (clean | carrier_rfi | radar_burst | mitigated)');
          this.println('  status                 Muestra estado de certificación de la observación');
          this.println('  export                 Descarga reporte de auditoría en formato JSON');
          this.println('  clear                  Limpia la consola');
          break;

        case 'catalog':
          this.println('Catálogo de Observaciones Benchmark:');
          window.ROVCatalog.forEach((obs, idx) => {
            this.println(`  [${idx + 1}] ID: ${obs.id}`);
            this.println(`      Nombre: ${obs.name}`);
            this.println(`      Telescopio: ${obs.metadata.telescope} | Banda: ${(obs.freqsHz[0]/1e6).toFixed(1)} - ${(obs.freqsHz[obs.freqsHz.length-1]/1e6).toFixed(1)} MHz`);
          });
          break;

        case 'load':
          if (!args[0]) {
            this.println('Error: especifique el ID de la observación. Ej: load fast-21cm-hi', 'cli-error');
            return;
          }
          const targetId = args[0].toLowerCase();
          const found = window.ROVCatalog.find(c => c.id.toLowerCase() === targetId);
          if (found) {
            this.app.loadObservation(found);
            this.println(`Observación cargada exitosamente: ${found.name}`, 'cli-success');
          } else {
            this.println(`Error: observación "${args[0]}" no encontrada. Use "catalog" para ver IDs válidos.`, 'cli-error');
          }
          break;

        case 'validate':
          const res = this.app.runValidation();
          this.println(`--- Resultado de Validación Metrológica & RFI ---`);
          this.println(`Certificación: ${res.readiness.stateBadge} (${res.readiness.score}/100)`);
          this.println(`Hallazgos: ${res.findings.length} (Errores: ${res.readiness.errorCount}, Advertencias: ${res.readiness.warningCount})`);
          this.println(`RFI Detectada: ${res.analysis.flaggedIndices.length} canales (${res.analysis.rfiPercentage.toFixed(1)}% del espectro, k=${this.app.sigmaThreshold}σ)`);
          this.println(`Kurtosis Espectral: ${res.analysis.kurtosis.toFixed(2)} | MAD Robust Sigma: ${res.analysis.robustSigma.toFixed(3)} K`);
          break;

        case 'threshold':
          if (!args[0] || isNaN(parseFloat(args[0]))) {
            this.println(`Umbral sigma actual: ${this.app.sigmaThreshold}σ. Uso: threshold <valor_numerico>`, 'cli-info');
            return;
          }
          const newK = Math.max(1.0, Math.min(10.0, parseFloat(args[0])));
          this.app.setSigmaThreshold(newK);
          this.println(`Umbral sigma de detección RFI ajustado a ${newK.toFixed(1)}σ.`, 'cli-success');
          break;

        case 'kurtosis':
          const kurt = this.app.currentAnalysis ? this.app.currentAnalysis.kurtosis : 0;
          this.println(`Exceso de Kurtosis Espectral (K = M4/M2² - 3): ${kurt.toFixed(4)}`);
          if (kurt > 4.0) {
            this.println(`ALERTA: Kurtosis elevada (> 4.0). Distribución fuertemente no gaussiana (posible RFI impulsiva o radar).`, 'cli-warning');
          } else {
            this.println(`Comportamiento estadístico compatible con ruido gaussiano térmico.`, 'cli-success');
          }
          break;

        case 'sonify':
          const mode = args[0] || 'clean';
          const validModes = ['clean', 'carrier_rfi', 'radar_burst', 'mitigated'];
          if (!validModes.includes(mode)) {
            this.println(`Modo no reconocido. Modos válidos: ${validModes.join(', ')}`, 'cli-error');
            return;
          }
          this.println(`Iniciando sonificación Web Audio [Modo: ${mode}] durante 5 segundos...`, 'cli-info');
          this.app.engine.playAudioDemo(mode, 5.0, () => {
            this.println(`Sonificación finalizada.`, 'cli-info');
          });
          break;

        case 'status':
          if (!this.app.currentReadiness) {
            this.println('No hay validación calculada.', 'cli-warning');
            return;
          }
          const rd = this.app.currentReadiness;
          this.println(`Estado: ${rd.stateBadge}`);
          this.println(`Índice de Preparación Científica: ${rd.score}%`);
          this.println(`Errores bloqueantes: ${rd.errorCount} | Advertencias: ${rd.warningCount}`);
          break;

        case 'export':
          this.app.exportReport();
          this.println('Reporte de auditoría JSON generado para descarga.', 'cli-success');
          break;

        case 'clear':
          this.clear();
          break;

        default:
          this.println(`Comando desconocido: "${cmd}". Escriba "help" para ver comandos válidos.`, 'cli-error');
          break;
      }
    }
  }

  window.ROVCLI = ROVCLI;
})(window);
