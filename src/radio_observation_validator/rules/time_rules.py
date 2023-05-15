import numpy as np
from typing import List
from .base import Rule
from ..models.core import Observation, Finding
from ..models.enums import RuleSeverity, ScientificImpact, FlagCategory, FindingType

class TimeMonotonicityRule(Rule):
    def evaluate(self, obs: Observation, **kwargs) -> List[Finding]:
        findings = []
        if obs.time_array_mjd is None:
            return findings
            
        times = obs.time_array_mjd
        diffs = np.diff(times)
        
        # Check backward jumps
        backward_idx = np.where(diffs < 0)[0]
        if len(backward_idx) > 0:
            findings.append(Finding(
                id="time.monotonicity.backward",
                type=FindingType.RULE_RESULT,
                category=FlagCategory.TIME,
                severity=RuleSeverity.ERROR,
                impact=ScientificImpact.BLOCKING,
                description=f"Found {len(backward_idx)} backward time jumps.",
                rationale="Time must be strictly monotonically increasing. Backward jumps indicate corrupt timestamps or overlapping scans.",
                affected_integrations=backward_idx.tolist()
            ))
            
        # Check duplicates
        zero_idx = np.where(diffs == 0)[0]
        if len(zero_idx) > 0:
            findings.append(Finding(
                id="time.monotonicity.duplicate",
                type=FindingType.RULE_RESULT,
                category=FlagCategory.TIME,
                severity=RuleSeverity.ERROR,
                impact=ScientificImpact.BLOCKING,
                description=f"Found {len(zero_idx)} duplicate timestamps.",
                rationale="Duplicate timestamps prevent determining the true temporal order and duration of integrations.",
                affected_integrations=zero_idx.tolist()
            ))
            
        return findings

class TimeGapRule(Rule):
    def evaluate(self, obs: Observation, **kwargs) -> List[Finding]:
        findings = []
        if obs.time_array_mjd is None or len(obs.time_array_mjd) < 2:
            return findings
            
        times = obs.time_array_mjd
        diffs = np.diff(times)
        
        median_dt = np.median(diffs)
        # Assuming gaps are when diff > 2.0 * median_dt (configurable in a real rule)
        # Using 1.5x as a conservative threshold for a missing integration
        gap_idx = np.where(diffs > 1.5 * median_dt)[0]
        
        if len(gap_idx) > 0:
            findings.append(Finding(
                id="time.gaps.dropped_integrations",
                type=FindingType.RULE_RESULT,
                category=FlagCategory.TIME,
                severity=RuleSeverity.WARNING,
                impact=ScientificImpact.LOCALIZED,
                description=f"Detected {len(gap_idx)} temporal gaps larger than expected integration time.",
                rationale="Gaps indicate missing data, dropped integrations, or intentional pausing. Integrations around gaps should not be adjacent in continuous analyses.",
                affected_integrations=gap_idx.tolist()
            ))
            
        return findings

def get_time_rules() -> List[Rule]:
    return [
        TimeMonotonicityRule(
            id="time.monotonicity",
            category=FlagCategory.TIME,
            severity=RuleSeverity.ERROR,
            impact=ScientificImpact.BLOCKING,
            description="Checks if timestamps are strictly increasing.",
            rationale="Time must advance forward continuously."
        ),
        TimeGapRule(
            id="time.gaps",
            category=FlagCategory.TIME,
            severity=RuleSeverity.WARNING,
            impact=ScientificImpact.LOCALIZED,
            description="Checks for unexpected gaps in the time series.",
            rationale="Identifies missing integrations or pauses."
        )
    ]
