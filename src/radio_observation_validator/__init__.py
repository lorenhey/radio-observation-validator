"""Validador de observaciones radioastronómicas single-dish (SDFITS, FITS, CSV).

Single-dish radio astronomy observation validator (SDFITS, FITS, CSV).
"""

__version__ = "0.8.0"

from .models import Observation, ObservationMetadata, ValidationState
from .parsers import CSVReader, SDFITSReader
from .validators import ValidationRunner
from .rules import get_generic_single_dish_profile

__all__ = [
    "Observation",
    "ObservationMetadata",
    "ValidationState",
    "CSVReader",
    "SDFITSReader",
    "ValidationRunner",
    "get_generic_single_dish_profile"
]
