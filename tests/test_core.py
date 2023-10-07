from radio_observation_validator.models.enums import ValidationState
from radio_observation_validator.synthetic import generate_synthetic_hi_observation

def test_enums():
    assert ValidationState.PASS == "PASS"

def test_synthetic_generator():
    obs = generate_synthetic_hi_observation()
    assert obs is not None
    assert obs.metadata.obs_id == "SYNTHETIC-HI-001"
    assert len(obs.time_array_mjd) == 60
    assert len(obs.freq_array_hz) == 4096
    assert obs.data_array.shape == (60, 4096, 1)
