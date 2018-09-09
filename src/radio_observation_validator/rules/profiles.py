from .base import ValidationProfile
from .time_rules import get_time_rules
from .spectral_rules import get_spectral_rules
from .metadata_rules import get_metadata_rules

def get_generic_single_dish_profile() -> ValidationProfile:
    rules = []
    rules.extend(get_time_rules())
    rules.extend(get_spectral_rules())
    rules.extend(get_metadata_rules())
    
    return ValidationProfile(
        name="generic_single_dish",
        description="Generic profile for single-dish observations",
        rules=rules
    )
