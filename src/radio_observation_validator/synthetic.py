import numpy as np
import pandas as pd
from pathlib import Path
from .models.core import Observation, ObservationMetadata, SpectralSetup, FileInfo
from .models.enums import ObservationMode, SpectralFrame

def generate_synthetic_hi_observation(path: Path = None) -> Observation:
    """
    Generates a realistic (but synthetic) H I 21cm observation with thermal noise and an astronomical line.
    """
    n_integrations = 60
    n_channels = 4096
    bandwidth_hz = 5e6 # 5 MHz
    center_freq = 1420.405e6 # H I rest freq
    integration_time = 1.0 # 1 second per integration
    
    # Time array (MJD)
    start_mjd = 60000.0
    times = start_mjd + np.arange(n_integrations) * (integration_time / 86400.0)
    
    # Freq array
    df = bandwidth_hz / n_channels
    freqs = center_freq - (bandwidth_hz/2) + np.arange(n_channels) * df
    
    # Generate thermal noise (white noise, scale roughly 1 K per bin for this example)
    # Radiometer equation: sigma = Tsys / sqrt(B * tau)
    # Let's mock Tsys = 50 K
    tsys = 50.0
    sigma = tsys / np.sqrt(df * integration_time)
    
    # Basic data array
    data = np.random.normal(0, sigma, size=(n_integrations, n_channels, 1))
    
    # Add a synthetic Gaussian line (H I)
    line_center = 1420.405e6
    line_width = 50e3 # 50 kHz width
    line_amp = 5.0 * sigma # 5 sigma peak
    
    profile = line_amp * np.exp(-0.5 * ((freqs - line_center) / line_width)**2)
    # Broadcast to all integrations
    data += profile[np.newaxis, :, np.newaxis]
    
    meta = ObservationMetadata(
        obs_id="SYNTHETIC-HI-001",
        mode=ObservationMode.TRACK,
        spectral_setup=SpectralSetup(
            center_frequency_hz=center_freq,
            bandwidth_hz=bandwidth_hz,
            channel_count=n_channels,
            channel_spacing_hz=df,
            rest_frequency_hz=1420.4057517667e6,
            frame=SpectralFrame.TOPOCENT
        )
    )
    
    if path is not None:
        # Export as CSV for demo purposes
        # Flatten data for CSV
        rows = []
        for t_idx, t in enumerate(times):
            for f_idx, f in enumerate(freqs):
                rows.append([t, f, data[t_idx, f_idx, 0]])
        df_out = pd.DataFrame(rows, columns=['time', 'frequency', 'power'])
        df_out.to_csv(path, index=False)
        
        meta.files.append(FileInfo(
            path=str(path),
            format="CSV",
            size_bytes=path.stat().st_size,
            sha256="fakehash"
        ))
    
    return Observation(
        metadata=meta,
        time_array_mjd=times,
        freq_array_hz=freqs,
        data_array=data
    )

def inject_time_gap(obs: Observation, integration_idx: int):
    """Introduces a time gap by removing an integration."""
    obs.time_array_mjd = np.delete(obs.time_array_mjd, integration_idx)
    obs.data_array = np.delete(obs.data_array, integration_idx, axis=0)

def inject_dead_channels(obs: Observation, channel_indices: list[int]):
    """Sets specific channels to 0 variance."""
    for ch in channel_indices:
        obs.data_array[:, ch, :] = 0.0
