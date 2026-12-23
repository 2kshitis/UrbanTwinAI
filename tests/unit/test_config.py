import json
from pathlib import Path

import pytest

from ai_engine import config

ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture(autouse=True)
def fresh_settings(monkeypatch):
    monkeypatch.delenv("URBANTWIN_CONFIG", raising=False)
    config.settings.cache_clear()
    yield
    config.settings.cache_clear()


def write_config(path, name):
    path.write_text(json.dumps({"city": {"name": name}}, ensure_ascii=False), encoding="utf-8")
    return path


def test_relative_path_is_resolved_from_project_root(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("URBANTWIN_CONFIG", "config/testville.json")
    expected = json.loads((ROOT / "config" / "testville.json").read_text(encoding="utf-8"))

    assert config.city()["name"] == expected["city"]["name"]


def test_absolute_path_is_used_as_given(monkeypatch, tmp_path):
    path = write_config(tmp_path / "city.json", "Elsewhere")
    monkeypatch.setenv("URBANTWIN_CONFIG", str(path))

    assert config.city()["name"] == "Elsewhere"


def test_config_is_read_as_utf8(monkeypatch, tmp_path):
    path = write_config(tmp_path / "city.json", "नागपुर")
    monkeypatch.setenv("URBANTWIN_CONFIG", str(path))

    assert config.city()["name"] == "नागपुर"


def test_explicitly_selected_missing_file_is_an_error(monkeypatch):
    monkeypatch.setenv("URBANTWIN_CONFIG", "config/no-such-city.json")

    with pytest.raises(FileNotFoundError, match="URBANTWIN_CONFIG.*no-such-city.json"):
        config.settings()


def test_malformed_file_error_names_the_file(monkeypatch, tmp_path):
    path = tmp_path / "broken.json"
    path.write_text('{"city": ', encoding="utf-8")
    monkeypatch.setenv("URBANTWIN_CONFIG", str(path))

    with pytest.raises(ValueError, match="broken.json"):
        config.settings()


@pytest.mark.parametrize("value", [None, ""])
def test_missing_default_file_falls_back_to_builtin_defaults(monkeypatch, tmp_path, value):
    monkeypatch.setattr(config, "DEFAULT_PATH", tmp_path / "absent.json")
    if value is not None:
        monkeypatch.setenv("URBANTWIN_CONFIG", value)

    assert config.city()["name"] == config.DEFAULTS["city"]["name"]
