import pytest
import numpy as np
from radio_observation_validator.models.core import Observation, ObservationMetadata, Target, Instrument, Finding
from radio_observation_validator.models.enums import ValidationState, RuleSeverity, ScientificImpact, FlagCategory
from radio_observation_validator.rules.time_rules import TimeMonotonicityRule, TimeGapRule
from radio_observation_validator.rules.spectral_rules import SpectralGridUniformityRule, DeadChannelRule
from radio_observation_validator.rules.profiles import get_generic_single_dish_profile
from radio_observation_validator.validators.runner import ValidationRunner
from radio_observation_validator.synthetic import generate_synthetic_hi_observation

def test_time_monotonicity_rule():
    rule = TimeMonotonicityRule(
        id="time.monotonicity",
        category=FlagCategory.TIME,
        severity=RuleSeverity.ERROR,
        impact=ScientificImpact.BLOCKING,
        description="Checks monotonicity.",
        rationale="Essential."
    )
    
    # 1. Monotonic times -> No findings
    obs_clean = generate_synthetic_hi_observation()
    findings_clean = rule.evaluate(obs_clean)
    assert len(findings_clean) == 0
    
    # 2. Injected backward jump
    times_corrupt = np.array([1.0, 2.0, 1.5, 4.0])
    obs_corrupt = Observation(
        metadata=obs_clean.metadata,
        time_array_mjd=times_corrupt,
        freq_array_hz=obs_clean.freq_array_hz,
        data_array=obs_clean.data_array[:4, :10, :]
    )
    findings_corrupt = rule.evaluate(obs_corrupt)
    assert len(findings_corrupt) == 1
    assert findings_corrupt[0].severity == RuleSeverity.ERROR
    assert "backward" in findings_corrupt[0].id

def test_time_gap_rule():
    rule = TimeGapRule(
        id="time.gaps",
        category=FlagCategory.TIME,
        severity=RuleSeverity.WARNING,
        impact=ScientificImpact.LOCALIZED,
        description="Checks gaps.",
        rationale="Essential."
    )
    
    # Uniform timestamps with one large gap at index 2
    times = np.array([10.0, 11.0, 12.0, 25.0, 26.0, 27.0])
    obs = Observation(
        metadata=ObservationMetadata(obs_id="GAP-TEST"),
        time_array_mjd=times
    )
    findings = rule.evaluate(obs)
    assert len(findings) == 1
    assert findings[0].severity == RuleSeverity.WARNING
    assert 2 in findings[0].affected_integrations

def test_spectral_grid_uniformity():
    rule = SpectralGridUniformityRule(
        id="spectral.grid",
        category=FlagCategory.FREQUENCY,
        severity=RuleSeverity.WARNING,
        impact=ScientificImpact.LOCALIZED,
        description="Checks spectral grid.",
        rationale="Essential."
    )
    
    # Uniform grid
    freqs_uniform = np.linspace(1400e6, 1425e6, 512)
    obs_clean = Observation(
        metadata=ObservationMetadata(obs_id="CLEAN-FREQ"),
        freq_array_hz=freqs_uniform
    )
    assert len(rule.evaluate(obs_clean)) == 0
    
    # Non-uniform grid with jump
    freqs_bad = np.array([1400e6, 1401e6, 1402e6, 1405e6, 1406e6])
    obs_bad = Observation(
        metadata=ObservationMetadata(obs_id="BAD-FREQ"),
        freq_array_hz=freqs_bad
    )
    findings = rule.evaluate(obs_bad)
    assert len(findings) >= 1
    assert any("non_uniform" in f.id for f in findings)

def test_dead_channel_rule():
    rule = DeadChannelRule(
        id="instrument.dead_channels",
        category=FlagCategory.INSTRUMENT,
        severity=RuleSeverity.WARNING,
        impact=ScientificImpact.LOCALIZED,
        description="Checks dead channels.",
        rationale="Essential."
    )
    
    # Synthetic data with 1 dead channel at index 5
    n_times, n_freqs, n_pols = 20, 32, 1
    data = np.random.normal(10.0, 1.0, size=(n_times, n_freqs, n_pols))
    data[:, 5, 0] = 0.0 # Exactly 0 variance
    
    obs = Observation(
        metadata=ObservationMetadata(obs_id="DEAD-TEST"),
        data_array=data
    )
    findings = rule.evaluate(obs)
    assert len(findings) == 1
    assert 5 in findings[0].affected_channels

def test_validation_runner_full_profile():
    obs = generate_synthetic_hi_observation()
    profile = get_generic_single_dish_profile()
    runner = ValidationRunner(profile)
    
    validated_obs = runner.validate(obs)
    assert validated_obs is obs
    assert hasattr(validated_obs, 'findings')
