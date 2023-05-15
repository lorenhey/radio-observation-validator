from enum import Enum

class ValidationState(str, Enum):
    PASS = "PASS"
    PASS_WITH_WARNINGS = "PASS WITH WARNINGS"
    PARTIALLY_USABLE = "PARTIALLY USABLE"
    FAIL = "FAIL"
    UNKNOWN = "UNKNOWN"
    NOT_EVALUABLE = "NOT EVALUABLE"

class RuleSeverity(str, Enum):
    ERROR = "ERROR"
    WARNING = "WARNING"
    INFO = "INFO"

class ScientificImpact(str, Enum):
    BLOCKING = "BLOCKING"
    DEGRADING = "DEGRADING"
    LOCALIZED = "LOCALIZED"
    INFORMATIONAL = "INFORMATIONAL"

class ObservationMode(str, Enum):
    TRACK = "TRACK"
    DRIFT_SCAN = "DRIFT_SCAN"
    ON_OFF = "ON_OFF"
    RASTER = "RASTER"
    FREQUENCY_SWITCH = "FREQUENCY_SWITCH"
    POSITION_SWITCH = "POSITION_SWITCH"
    CUSTOM = "CUSTOM"
    UNKNOWN = "UNKNOWN"

class SpectralFrame(str, Enum):
    TOPOCENT = "TOPOCENT"
    BARYCENT = "BARYCENT"
    HELIOCENTRIC = "HELIOCENTRIC"
    LSRK = "LSRK"
    LSRD = "LSRD"
    GALACTOCENTRIC = "GALACTOCENTRIC"
    UNKNOWN = "UNKNOWN"

class DopplerConvention(str, Enum):
    RADIO = "RADIO"
    OPTICAL = "OPTICAL"
    RELATIVISTIC = "RELATIVISTIC"
    UNKNOWN = "UNKNOWN"

class Polarization(str, Enum):
    I = "I"
    Q = "Q"
    U = "U"
    V = "V"
    RR = "RR"
    LL = "LL"
    RL = "RL"
    LR = "LR"
    XX = "XX"
    YY = "YY"
    XY = "XY"
    YX = "YX"

class CalibrationStatus(str, Enum):
    UNCALIBRATED = "UNCALIBRATED"
    RELATIVE = "RELATIVE"
    GAIN_CALIBRATED = "GAIN_CALIBRATED"
    TEMPERATURE_CALIBRATED = "TEMPERATURE_CALIBRATED"
    FLUX_CALIBRATED = "FLUX_CALIBRATED"
    UNKNOWN = "UNKNOWN"

class FlagCategory(str, Enum):
    FILE = "FILE"
    TIME = "TIME"
    FREQUENCY = "FREQUENCY"
    POINTING = "POINTING"
    INSTRUMENT = "INSTRUMENT"
    SATURATION = "SATURATION"
    CALIBRATION = "CALIBRATION"
    RFI = "RFI"
    BASELINE = "BASELINE"
    NOISE = "NOISE"
    METADATA = "METADATA"

class FindingType(str, Enum):
    OBSERVED = "OBSERVED"
    DERIVED = "DERIVED"
    RULE_RESULT = "RULE_RESULT"
    HYPOTHESIS = "HYPOTHESIS"
