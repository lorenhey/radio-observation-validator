from typing import Protocol, Union
from pathlib import Path
from ..models.core import Observation

class ObservationReader(Protocol):
    def read(self, path: Union[str, Path]) -> Observation:
        """
        Reads a file and constructs an Observation instance.
        Must handle its own specific file integrity checks.
        """
        ...
