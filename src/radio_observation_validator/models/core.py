from typing import List, Optional, Dict, Any, Union
from pydantic import BaseModel, Field
import numpy as np

from .enums import (
    ValidationState, RuleSeverity, ScientificImpact, ObservationMode,
    SpectralFrame, DopplerConvention, CalibrationStatus, FlagCategory, FindingType
)

class FileInfo(BaseModel):
    path: str
    format: str
    size_bytes: int
    sha256: str
    is_corrupt: bool = False
    truncated: bool = False

class Target(BaseModel):
    name: Optional[str] = None
    ra_deg: Optional[float] = None
    dec_deg: Optional[float] = None
    frame: str = "UNKNOWN"
    epoch: str = "UNKNOWN"
    glon_deg: Optional[float] = None
    glat_deg: Optional[float] = None

class Site(BaseModel):
    name: Optional[str] = None
    lat_deg: Optional[float] = None
    lon_deg: Optional[float] = None
    alt_m: Optional[float] = None

class SpectralSetup(BaseModel):
    center_frequency_hz: Optional[float] = None
    bandwidth_hz: Optional[float] = None
    channel_count: Optional[int] = None
    channel_spacing_hz: Optional[float] = None
    rest_frequency_hz: Optional[float] = None
    frame: SpectralFrame = SpectralFrame.UNKNOWN
    doppler_convention: DopplerConvention = DopplerConvention.UNKNOWN

class Instrument(BaseModel):
    telescope: Optional[str] = None
    receiver: Optional[str] = None
    backend: Optional[str] = None
    sample_rate_hz: Optional[float] = None
    bit_depth: Optional[int] = None
    beam_fwhm_deg: Optional[float] = None

class Finding(BaseModel):
    id: str
    type: FindingType
    category: FlagCategory
    severity: RuleSeverity
    impact: ScientificImpact
    description: str
    affected_integrations: Optional[List[int]] = None
    affected_channels: Optional[List[int]] = None
    affected_time_range: Optional[tuple[float, float]] = None
    affected_freq_range: Optional[tuple[float, float]] = None
    rationale: str

class ObservationMetadata(BaseModel):
    obs_id: str
    mode: ObservationMode = ObservationMode.UNKNOWN
    target: Target = Field(default_factory=Target)
    site: Site = Field(default_factory=Site)
    instrument: Instrument = Field(default_factory=Instrument)
    spectral_setup: SpectralSetup = Field(default_factory=SpectralSetup)
    calibration_status: CalibrationStatus = CalibrationStatus.UNKNOWN
    files: List[FileInfo] = Field(default_factory=list)
    start_time_mjd: Optional[float] = None
    end_time_mjd: Optional[float] = None
    integration_time_s: Optional[float] = None

class ObservationSegment(BaseModel):
    """
    A chunk of data where the configuration (frequency, gain, target, etc.) is constant.
    """
    segment_id: int
    metadata: ObservationMetadata
    start_idx: int
    end_idx: int

class Observation(BaseModel):
    """
    The root entity containing metadata, data pointers, and findings.
    For lazy loading, the actual data is not strictly loaded into memory here, 
    but we hold references or Dask/Xarray objects if needed.
    """
    metadata: ObservationMetadata
    segments: List[ObservationSegment] = Field(default_factory=list)
    findings: List[Finding] = Field(default_factory=list)
    
    # Internal arrays/metadata for validation (lazy loaded or pointers)
    # Using Any for now to allow numpy arrays or dask arrays
    time_array_mjd: Any = None 
    freq_array_hz: Any = None
    data_array: Any = None # shape (time, freq, pol)
    
    class Config:
        arbitrary_types_allowed = True
