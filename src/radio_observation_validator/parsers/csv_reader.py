import pandas as pd
import numpy as np
import hashlib
from pathlib import Path
from typing import Union
from astropy.time import Time

from .base import ObservationReader
from ..models.core import Observation, ObservationMetadata, FileInfo, SpectralSetup
from ..models.enums import ObservationMode

class CSVReader:
    def __init__(self, time_col='time', freq_col='frequency', power_col='power'):
        self.time_col = time_col
        self.freq_col = freq_col
        self.power_col = power_col
        
    def _hash_file(self, path: Path) -> str:
        sha256 = hashlib.sha256()
        with open(path, "rb") as f:
            for chunk in iter(lambda: f.read(4096), b""):
                sha256.update(chunk)
        return sha256.hexdigest()

    def read(self, path: Union[str, Path]) -> Observation:
        path = Path(path)
        file_hash = self._hash_file(path)
        file_size = path.stat().st_size
        
        df = pd.read_csv(path)
        
        # Simple pivot or extraction
        # Assuming the CSV is time, freq, power
        # We need to reshape into time_array, freq_array, data_array(time, freq)
        
        # Determine unique times and freqs
        if self.time_col in df.columns:
            times = np.sort(df[self.time_col].unique())
            # Convert to MJD assuming ISO strings for now, or just floats if already MJD
            try:
                if df[self.time_col].dtype == object:
                    times_mjd = Time(times).mjd
                else:
                    times_mjd = times # Assume MJD or seconds. For now, keep as is
            except:
                times_mjd = times
        else:
            times_mjd = np.array([0.0]) # single integration
            
        freqs = np.sort(df[self.freq_col].unique())
        
        # Reshape data
        if self.time_col in df.columns:
            pivot_df = df.pivot(index=self.time_col, columns=self.freq_col, values=self.power_col)
            data_array = pivot_df.values.reshape((len(times_mjd), len(freqs), 1)) # (time, freq, pol)
        else:
            data_array = df[self.power_col].values.reshape((1, len(freqs), 1))
            
        file_info = FileInfo(
            path=str(path),
            format="CSV",
            size_bytes=file_size,
            sha256=file_hash
        )
        
        metadata = ObservationMetadata(
            obs_id=path.stem,
            mode=ObservationMode.CUSTOM,
            files=[file_info],
            spectral_setup=SpectralSetup(
                channel_count=len(freqs)
            )
        )
        
        return Observation(
            metadata=metadata,
            time_array_mjd=times_mjd,
            freq_array_hz=freqs,
            data_array=data_array
        )
