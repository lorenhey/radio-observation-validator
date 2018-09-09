from typing import Protocol, List, Any, Callable
from pydantic import BaseModel
from ..models.core import Finding, Observation
from ..models.enums import RuleSeverity, ScientificImpact, FlagCategory, FindingType

class Rule(BaseModel):
    id: str
    category: FlagCategory
    severity: RuleSeverity
    impact: ScientificImpact
    description: str
    rationale: str
    
    def evaluate(self, obs: Observation, **kwargs) -> List[Finding]:
        """
        Evaluate the rule against the observation and return a list of findings.
        If no issues are found, return an empty list.
        """
        raise NotImplementedError

class Profile(BaseModel):
    name: str
    description: str
    active_rules: List[str]  # List of Rule IDs to run

class ValidationProfile:
    def __init__(self, name: str, description: str, rules: List[Rule]):
        self.name = name
        self.description = description
        self.rules = {rule.id: rule for rule in rules}
        
    def run(self, obs: Observation) -> List[Finding]:
        findings = []
        for rule_id, rule in self.rules.items():
            findings.extend(rule.evaluate(obs))
        return findings
