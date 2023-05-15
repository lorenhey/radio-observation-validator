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

app = typer.Typer(help="Radio Observation Validator (ROV)")
console = Console()

@app.command()
def validate(
    file_path: Path = typer.Argument(..., help="Path to the observation file"),
    profile: str = typer.Option("generic", help="Validation profile to use")
):
    """
    Validates an observation file.
    """
    console.print(f"[bold blue]Radio Observation Validator[/bold blue]")
    console.print(f"Validating file: {file_path}")
    
    if not file_path.exists():
        console.print(f"[bold red]Error:[/] File {file_path} does not exist.")
        raise typer.Exit(code=1)
        
    # Pick parser
    ext = file_path.suffix.lower()
    if ext == '.csv':
        reader = CSVReader()
    elif ext in ['.fits', '.sdfits']:
        reader = SDFITSReader()
    else:
        console.print(f"[bold red]Error:[/] Unsupported extension {ext}.")
        raise typer.Exit(code=1)
        
    try:
        obs = reader.read(file_path)
    except Exception as e:
        console.print(f"[bold red]Import Error:[/] {str(e)}")
        raise typer.Exit(code=3)
        
    console.print(f"Loaded Observation: {obs.metadata.obs_id}")
    console.print(f"Data shape: {obs.data_array.shape if obs.data_array is not None else 'Unknown'}")
    
    # Run validation
    val_profile = get_generic_single_dish_profile()
    runner = ValidationRunner(val_profile)
    
    console.print("Running validation rules...")
    obs = runner.validate(obs)
    
    # Report findings
    if not obs.findings:
        console.print("[bold green]All checks PASSED![/bold green]")
        raise typer.Exit(code=0)
        
    table = Table(title="Validation Findings")
    table.add_column("Category", style="cyan")
    table.add_column("Severity", style="magenta")
    table.add_column("Impact", style="red")
    table.add_column("Description", style="green")
    
    for f in obs.findings:
        table.add_row(f.category.value, f.severity.value, f.impact.value, f.description)
        
    console.print(table)
    
    blocking = sum(1 for f in obs.findings if f.impact == ScientificImpact.BLOCKING)
    if blocking > 0:
        console.print(f"\n[bold red]Science readiness: PARTIALLY USABLE or FAIL ({blocking} blocking issues)[/bold red]")
        raise typer.Exit(code=2)
    else:
        console.print("\n[bold yellow]Science readiness: PASS WITH WARNINGS[/bold yellow]")
        raise typer.Exit(code=1)

@app.command()
def demo():
    """
    Runs the flagship demo with a synthetic observation containing deliberate faults.
    """
    from ..synthetic import generate_synthetic_hi_observation, inject_time_gap, inject_dead_channels
    from ..rules.profiles import get_generic_single_dish_profile
    from ..validators.runner import ValidationRunner
    
    console.print("[bold blue]Starting Flagship Demo...[/bold blue]")
    console.print("Generating synthetic H I 21cm observation (60 integrations, 4096 channels)...")
    
    # 1. Generate clean observation
    obs = generate_synthetic_hi_observation()
    
    # 2. Inject faults
    console.print("Injecting deliberate time gap at integration 15...")
    inject_time_gap(obs, 15)
    
    console.print("Injecting dead channels [1024, 1025, 1026, 1027]...")
    inject_dead_channels(obs, [1024, 1025, 1026, 1027])
    
    # 3. Validate
    val_profile = get_generic_single_dish_profile()
    runner = ValidationRunner(val_profile)
    
    console.print("\n[bold cyan]Running validation rules...[/bold cyan]")
    obs = runner.validate(obs)
    
    table = Table(title="Validation Findings")
    table.add_column("Category", style="cyan")
    table.add_column("Severity", style="magenta")
    table.add_column("Impact", style="red")
    table.add_column("Description", style="green")
    
    for f in obs.findings:
        table.add_row(f.category.value, f.severity.value, f.impact.value, f.description)
        
    console.print(table)
    
    blocking = sum(1 for f in obs.findings if f.impact == ScientificImpact.BLOCKING)
    if blocking > 0:
        console.print(f"\n[bold red]Science readiness: PARTIALLY USABLE or FAIL ({blocking} blocking issues)[/bold red]")
    else:
        console.print("\n[bold yellow]Science readiness: PASS WITH WARNINGS[/bold yellow]")

def run():
    app()

if __name__ == "__main__":
    run()
