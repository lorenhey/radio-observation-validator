from typing import List
from .base import Rule
from ..models.core import Observation, Finding
from ..models.enums import RuleSeverity, ScientificImpact, FlagCategory, FindingType

class PointingRule(Rule):
    def evaluate(self, obs: Observation, **kwargs) -> List[Finding]:
        findings = []
        target = obs.metadata.target
        
        if target.ra_deg is None and target.glon_deg is None:
            findings.append(Finding(
                id="metadata.target.no_coords",
                type=FindingType.OBSERVED,
                category=FlagCategory.POINTING,
                severity=RuleSeverity.INFO,
                impact=ScientificImpact.INFORMATIONAL,
                description="Target coordinates are not provided.",
                rationale="Cannot evaluate pointing offsets or elevations without target coordinates."
            ))
            
        return findings

def get_metadata_rules() -> List[Rule]:
    return [
        PointingRule(
            id="metadata.target",
            category=FlagCategory.POINTING,
            severity=RuleSeverity.INFO,
            impact=ScientificImpact.INFORMATIONAL,
            description="Checks completeness of target metadata.",
            rationale="Essential for spatial association."
        )
    ]
