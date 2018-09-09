from typing import Union
from pathlib import Path
import hashlib
import numpy as np
from astropy.io import fits
from astropy.time import Time

from .base import ObservationReader
from ..models.core import Observation, ObservationMetadata, FileInfo, SpectralSetup
from ..models.enums import ObservationMode

class SDFITSReader:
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
        
        with fits.open(path) as hdul:
            # Find the SINGLE DISH table
            sd_hdu = None
            for hdu in hdul:
                if 'EXTNAME' in hdu.header and hdu.header['EXTNAME'] == 'SINGLE DISH':
                    sd_hdu = hdu
                    break
            
            if sd_hdu is None:
                # Fallback to first BinTableHDU
                for hdu in hdul:
                    if isinstance(hdu, fits.BinTableHDU):
                        sd_hdu = hdu
                        break
            
            if sd_hdu is None:
                raise ValueError("No suitable binary table found for SDFITS.")
            
            data = sd_hdu.data
            header = sd_hdu.header
            
            # Extract Time
            if 'DATE-OBS' in data.columns.names:
                time_strs = data['DATE-OBS']
                # Astropy time conversion might be slow for large arrays, but let's do it
                # For SDFITS, time is usually MJD or string
                if time_strs.dtype.kind in ('S', 'U'):
                    times = Time(time_strs, format='isot', scale='utc').mjd
                else:
                    times = time_strs
            elif 'TIME' in data.columns.names:
                times = data['TIME'] # Usually seconds or days, metadata dependent
            else:
                times = np.arange(len(data))
                
            # Extract Data
            if 'DATA' in data.columns.names:
                spectra = data['DATA']
            elif 'SPECTRA' in data.columns.names:
                spectra = data['SPECTRA']
            else:
                raise ValueError("No DATA column found in SDFITS table.")
                
            # Spectral axis
            # Simplified frequency calculation from CRVAL1, CDELT1, CRPIX1
            if 'CRVAL1' in data.columns.names:
                crval1 = data['CRVAL1']
                cdelt1 = data['CDELT1']
                crpix1 = data['CRPIX1']
            else:
                crval1 = header.get('CRVAL1', 0)
                cdelt1 = header.get('CDELT1', 1)
                crpix1 = header.get('CRPIX1', 1)
                
            n_channels = spectra.shape[-1]
            
            # Assume 1D spectrum per row for now.
            # freq = CRVAL1 + (np.arange(1, n_channels+1) - CRPIX1) * CDELT1
            # If crval1 is an array, freq is a 2D array (time, freq). For IR, we want a common grid if possible,
            # or we store the median/first grid and detect changes.
            
            if isinstance(crval1, np.ndarray):
                freq_array = crval1[0] + (np.arange(1, n_channels + 1) - crpix1[0]) * cdelt1[0]
            else:
                freq_array = crval1 + (np.arange(1, n_channels + 1) - crpix1) * cdelt1
                
            file_info = FileInfo(
                path=str(path),
                format="SDFITS",
                size_bytes=file_size,
                sha256=file_hash
            )
            
            metadata = ObservationMetadata(
                obs_id=path.stem,
                files=[file_info],
                spectral_setup=SpectralSetup(
                    channel_count=n_channels
                )
            )
            
            return Observation(
                metadata=metadata,
                time_array_mjd=times,
                freq_array_hz=freq_array,
                data_array=spectra.reshape((len(times), n_channels, 1)) # Add pol dimension
            )
