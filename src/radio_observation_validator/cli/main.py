"""Interfaz de línea de comandos para radio-observation-validator (ROV).

Command-line interface for radio-observation-validator (ROV).
"""

import typer
import json
from pathlib import Path
from rich.console import Console
from rich.table import Table

from ..parsers.csv_reader import CSVReader
from ..parsers.sdfits_reader import SDFITSReader
from ..validators.runner import ValidationRunner
from ..rules.profiles import get_generic_single_dish_profile
from ..models.enums import ScientificImpact, RuleSeverity

app = typer.Typer(
    help="Validador de observaciones radioastronómicas single-dish (ROV). / Single-dish radio astronomy observation validator (ROV)."
)
console = Console()


def _cli_texts(lang: str) -> dict[str, str]:
    if lang.lower().startswith("en"):
        return {
            "banner": "[bold blue]Radio Observation Validator[/bold blue]",
            "validating": "Validating file: {path}",
            "missing_file": "[bold red]Error:[/] File {path} does not exist.",
            "unsupported_ext": "[bold red]Error:[/] Unsupported extension {ext}.",
            "import_error": "[bold red]Import Error:[/] {err}",
            "loaded_obs": "Loaded Observation: {obs_id}",
            "data_shape": "Data shape: {shape}",
            "unknown": "Unknown",
            "running_rules": "Running validation rules...",
            "all_passed": "[bold green]All checks PASSED![/bold green]",
            "table_title": "Validation Findings",
            "col_category": "Category",
            "col_severity": "Severity",
            "col_impact": "Impact",
            "col_description": "Description",
            "readiness_blocking": "\n[bold red]Science readiness: PARTIALLY USABLE or FAIL ({count} blocking issues)[/bold red]",
            "readiness_warn": "\n[bold yellow]Science readiness: PASS WITH WARNINGS[/bold yellow]",
            "demo_start": "[bold blue]Starting Flagship Demo...[/bold blue]",
            "demo_gen": "Generating synthetic H I 21cm observation (60 integrations, 4096 channels)...",
            "demo_gap": "Injecting deliberate time gap at integration 15...",
            "demo_dead": "Injecting dead channels [1024, 1025, 1026, 1027]...",
            "demo_run": "\n[bold cyan]Running validation rules...[/bold cyan]",
        }
    return {
        "banner": "[bold blue]Radio Observation Validator (ROV)[/bold blue]",
        "validating": "Validando archivo: {path}",
        "missing_file": "[bold red]Error:[/] El archivo {path} no existe.",
        "unsupported_ext": "[bold red]Error:[/] Extensión no soportada {ext}.",
        "import_error": "[bold red]Error de importación:[/] {err}",
        "loaded_obs": "Observación cargada: {obs_id}",
        "data_shape": "Forma de datos: {shape}",
        "unknown": "Desconocida",
        "running_rules": "Ejecutando reglas de validación...",
        "all_passed": "[bold green]Todas las verificaciones aprobaron (PASS).[/bold green]",
        "table_title": "Hallazgos de validación",
        "col_category": "Categoría",
        "col_severity": "Severidad",
        "col_impact": "Impacto",
        "col_description": "Descripción",
        "readiness_blocking": "\n[bold red]Preparación científica: PARTIALLY USABLE o FAIL ({count} hallazgos bloqueantes)[/bold red]",
        "readiness_warn": "\n[bold yellow]Preparación científica: PASS WITH WARNINGS[/bold yellow]",
        "demo_start": "[bold blue]Iniciando demostración sintética...[/bold blue]",
        "demo_gen": "Generando observación sintética H I 21 cm (60 integraciones, 4096 canales)...",
        "demo_gap": "Inyectando hueco temporal deliberado en la integración 15...",
        "demo_dead": "Inyectando canales muertos [1024, 1025, 1026, 1027]...",
        "demo_run": "\n[bold cyan]Ejecutando reglas de validación...[/bold cyan]",
    }


@app.command()
def validate(
    file_path: Path = typer.Argument(
        ...,
        help="Ruta al archivo de observación (.sdfits, .fits o .csv). / Path to the observation file (.sdfits, .fits, or .csv).",
    ),
    profile: str = typer.Option(
        "generic",
        help="Perfil de validación a utilizar. / Validation profile to use.",
    ),
    lang: str = typer.Option(
        "es",
        "--lang",
        help="Idioma de salida (es|en). / Output language (es|en).",
    ),
):
    """Valida un archivo de observación radioastronómica. / Validates a radio astronomy observation file."""
    t = _cli_texts(lang)
    console.print(t["banner"])
    console.print(t["validating"].format(path=file_path))

    if not file_path.exists():
        console.print(t["missing_file"].format(path=file_path))
        raise typer.Exit(code=1)

    # Pick parser
    ext = file_path.suffix.lower()
    if ext == '.csv':
        reader = CSVReader()
    elif ext in ['.fits', '.sdfits']:
        reader = SDFITSReader()
    else:
        console.print(t["unsupported_ext"].format(ext=ext))
        raise typer.Exit(code=1)

    try:
        obs = reader.read(file_path)
    except Exception as e:
        console.print(t["import_error"].format(err=str(e)))
        raise typer.Exit(code=3)

    console.print(t["loaded_obs"].format(obs_id=obs.metadata.obs_id))
    console.print(t["data_shape"].format(shape=obs.data_array.shape if obs.data_array is not None else t["unknown"]))

    # Run validation
    val_profile = get_generic_single_dish_profile()
    runner = ValidationRunner(val_profile)

    console.print(t["running_rules"])
    obs = runner.validate(obs)

    # Report findings
    if not obs.findings:
        console.print(t["all_passed"])
        raise typer.Exit(code=0)

    table = Table(title=t["table_title"])
    table.add_column(t["col_category"], style="cyan")
    table.add_column(t["col_severity"], style="magenta")
    table.add_column(t["col_impact"], style="red")
    table.add_column(t["col_description"], style="green")

    for f in obs.findings:
        table.add_row(f.category.value, f.severity.value, f.impact.value, f.description)

    console.print(table)

    blocking = sum(1 for f in obs.findings if f.impact == ScientificImpact.BLOCKING)
    if blocking > 0:
        console.print(t["readiness_blocking"].format(count=blocking))
        raise typer.Exit(code=2)
    else:
        console.print(t["readiness_warn"])
        raise typer.Exit(code=1)


@app.command()
def demo(
    lang: str = typer.Option(
        "es",
        "--lang",
        help="Idioma de salida (es|en). / Output language (es|en).",
    ),
):
    """Ejecuta una demostración con fallos sintéticos controlados. / Runs the flagship demo with a synthetic observation containing deliberate faults."""
    from ..synthetic import generate_synthetic_hi_observation, inject_time_gap, inject_dead_channels
    from ..rules.profiles import get_generic_single_dish_profile
    from ..validators.runner import ValidationRunner

    t = _cli_texts(lang)
    console.print(t["demo_start"])
    console.print(t["demo_gen"])

    # 1. Generate clean observation
    obs = generate_synthetic_hi_observation()

    # 2. Inject faults
    console.print(t["demo_gap"])
    inject_time_gap(obs, 15)

    console.print(t["demo_dead"])
    inject_dead_channels(obs, [1024, 1025, 1026, 1027])

    # 3. Validate
    val_profile = get_generic_single_dish_profile()
    runner = ValidationRunner(val_profile)

    console.print(t["demo_run"])
    obs = runner.validate(obs)

    table = Table(title=t["table_title"])
    table.add_column(t["col_category"], style="cyan")
    table.add_column(t["col_severity"], style="magenta")
    table.add_column(t["col_impact"], style="red")
    table.add_column(t["col_description"], style="green")

    for f in obs.findings:
        table.add_row(f.category.value, f.severity.value, f.impact.value, f.description)

    console.print(table)

    blocking = sum(1 for f in obs.findings if f.impact == ScientificImpact.BLOCKING)
    if blocking > 0:
        console.print(t["readiness_blocking"].format(count=blocking))
    else:
        console.print(t["readiness_warn"])


def run():
    app()


if __name__ == "__main__":
    run()
