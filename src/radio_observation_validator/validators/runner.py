from typing import List
from ..models.core import Observation, Finding
from ..rules.base import ValidationProfile

class ValidationRunner:
    def __init__(self, profile: ValidationProfile):
        self.profile = profile
        
    def validate(self, obs: Observation) -> Observation:
        """
        Runs validation and mutates the Observation by attaching findings.
        Does NOT modify the actual raw data.
        """
        findings = self.profile.run(obs)
        obs.findings.extend(findings)
        return obs
