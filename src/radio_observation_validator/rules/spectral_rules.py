import numpy as np
from typing import List
from .base import Rule
from ..models.core import Observation, Finding
from ..models.enums import RuleSeverity, ScientificImpact, FlagCategory, FindingType, SpectralFrame

class SpectralGridUniformityRule(Rule):
    def evaluate(self, obs: Observation, **kwargs) -> List[Finding]:
        findings = []
        if obs.freq_array_hz is None or len(obs.freq_array_hz) < 2:
            return findings
            
        freqs = obs.freq_array_hz
        diffs = np.diff(freqs)
        
        median_spacing = np.median(diffs)
        
        # Check for uniformity (allowing tiny floating point tolerance)
        tolerance = 1e-6 * abs(median_spacing) if median_spacing != 0 else 1e-6
        non_uniform = np.where(np.abs(diffs - median_spacing) > tolerance)[0]
        
        if len(non_uniform) > 0:
            findings.append(Finding(
                id="spectral.grid.non_uniform",
                type=FindingType.RULE_RESULT,
                category=FlagCategory.FREQUENCY,
                severity=RuleSeverity.WARNING,
                impact=ScientificImpact.LOCALIZED,
                description=f"Spectral grid is not uniformly sampled. Found {len(non_uniform)} step anomalies.",
                rationale="Many DSP algorithms and analysis tools assume a strictly uniform spectral grid.",
                affected_channels=non_uniform.tolist()
            ))
            
        # Check for duplicates or zero spacing
        zero_spacing = np.where(diffs == 0)[0]
        if len(zero_spacing) > 0:
            findings.append(Finding(
                id="spectral.grid.duplicate_channels",
                type=FindingType.RULE_RESULT,
                category=FlagCategory.FREQUENCY,
                severity=RuleSeverity.ERROR,
                impact=ScientificImpact.BLOCKING,
                description=f"Found {len(zero_spacing)} duplicate frequency channels.",
                rationale="Duplicate frequencies break monotonicity and spectral representation.",
                affected_channels=zero_spacing.tolist()
            ))
            
        return findings

class DeadChannelRule(Rule):
    def evaluate(self, obs: Observation, **kwargs) -> List[Finding]:
        findings = []
        if obs.data_array is None:
            return findings
            
        # Variance across time for each channel
        # Assuming data shape is (time, freq, pol) or (time, freq)
        if obs.data_array.ndim == 3:
            variance = np.var(obs.data_array, axis=0) # shape (freq, pol)
            # Find channels where variance is exactly 0 across all pols
            dead_channels = np.where(np.all(variance == 0, axis=-1))[0]
        else:
            variance = np.var(obs.data_array, axis=0)
            dead_channels = np.where(variance == 0)[0]
            
        if len(dead_channels) > 0:
            findings.append(Finding(
                id="spectral.health.dead_channels",
                type=FindingType.RULE_RESULT,
                category=FlagCategory.INSTRUMENT,
                severity=RuleSeverity.WARNING,
                impact=ScientificImpact.LOCALIZED,
                description=f"Found {len(dead_channels)} dead channels (zero variance).",
                rationale="Zero variance across integrations indicates digital saturation, hardware failure, or masking before validation.",
                affected_channels=dead_channels.tolist()
            ))
            
        return findings

class SpectralFrameRule(Rule):
    def evaluate(self, obs: Observation, **kwargs) -> List[Finding]:
        findings = []
        
        if obs.metadata.spectral_setup.frame == SpectralFrame.UNKNOWN:
            findings.append(Finding(
                id="spectral.frame.unknown",
                type=FindingType.OBSERVED,
                category=FlagCategory.METADATA,
                severity=RuleSeverity.WARNING,
                impact=ScientificImpact.DEGRADING,
                description="Spectral reference frame is not declared (UNKNOWN).",
                rationale="Without a reference frame (e.g. LSRK, TOPOCENT), velocity conversions and cross-observation averaging are scientifically invalid."
            ))
            
        return findings

def get_spectral_rules() -> List[Rule]:
    return [
        SpectralGridUniformityRule(
            id="spectral.grid",
            category=FlagCategory.FREQUENCY,
            severity=RuleSeverity.ERROR,
            impact=ScientificImpact.BLOCKING,
            description="Checks if spectral grid is uniform and monotonic.",
            rationale="A valid spectral array must be monotonic."
        ),
        SpectralFrameRule(
            id="spectral.frame",
            category=FlagCategory.METADATA,
            severity=RuleSeverity.WARNING,
            impact=ScientificImpact.DEGRADING,
            description="Checks if spectral frame is declared.",
            rationale="Necessary for robust kinematics."
        ),
        DeadChannelRule(
            id="spectral.health",
            category=FlagCategory.INSTRUMENT,
            severity=RuleSeverity.WARNING,
            impact=ScientificImpact.LOCALIZED,
            description="Identifies dead channels.",
            rationale="Dead channels corrupt spectral lines and continuums if not flagged."
        )
    ]
