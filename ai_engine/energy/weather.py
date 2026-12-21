"""Modeled weather source for hypothetical energy scenarios."""
import json
import logging
import math
import time
from datetime import datetime, timedelta, timezone
from threading import Lock
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import urlopen

from ai_engine.config import city

logger = logging.getLogger(__name__)

class WeatherUnavailable(RuntimeError):
    pass

class SolarWeatherService:
    def __init__(self, opener=urlopen, clock=time.monotonic):
        self.opener = opener
        self.clock = clock
        self.lock = Lock()
        self.cached = None
        self.expires = 0
        self.retry_at = 0

    def get(self):
        with self.lock:
            now = self.clock()
            if self.cached is not None and now < self.expires:
                return self.cached
            if now < self.retry_at:
                if self.cached is not None:
                    return {**self.cached, "mode": "cached_forecast"}
                raise WeatherUnavailable("Weather source temporarily unavailable")
            try:
                params = dict(latitude=city()["latitude"], longitude=city()["longitude"],
                    hourly="shortwave_radiation,temperature_2m", timezone="GMT", forecast_days=1)
                with self.opener("https://api.open-meteo.com/v1/forecast?" + urlencode(params), timeout=8) as response:
                    raw = response.read(262145)
                if len(raw) > 262144:
                    raise ValueError("Response too large")
                data = json.loads(raw)
                h = data["hourly"]
                u = data["hourly_units"]
                if data["utc_offset_seconds"] != 0 or u["shortwave_radiation"] != "W/m²" or u["temperature_2m"] != "°C":
                    raise ValueError("Unexpected units or timezone")
                times = [datetime.fromisoformat(t) for t in h["time"]]
                if len(times) != 24 or any(b-a != timedelta(hours=1) for a,b in zip(times,times[1:])):
                    raise ValueError("Invalid intervals")
                for key, lo, hi in [("shortwave_radiation",0,1500),("temperature_2m",-50,65)]:
                    if len(h[key]) != 24 or any(type(v) not in (int,float) or not math.isfinite(v) or not lo <= v <= hi for v in h[key]):
                        raise ValueError("Invalid weather values")
                self.cached = {"source":"Open-Meteo", "modeled":True, "timezone":"UTC",
                    "retrieved_utc":datetime.now(timezone.utc).isoformat(),
                    "grid_coordinates":[data["latitude"],data["longitude"]],
                    "timestamp_semantics":"radiation_preceding_hour",
                    "time":h["time"], "shortwave_radiation":h["shortwave_radiation"],
                    "temperature_2m":h["temperature_2m"]}
                self.expires = self.clock()+900
                self.retry_at = 0
                return self.cached
            except (OSError, ValueError, KeyError, TypeError, OverflowError) as exc:
                logger.warning("Energy weather retrieval failed: %s: %s", type(exc).__name__, str(exc)[:300])
                delay = 60
                if isinstance(exc, HTTPError) and exc.code == 429:
                    delay = 900
                    try:
                        delay = max(delay, int(exc.headers.get('Retry-After', '900')))
                    except (ValueError, TypeError, AttributeError):
                        pass
                self.retry_at = self.clock()+delay
                if self.cached is not None:
                    return {**self.cached, "mode": "cached_forecast"}
                raise WeatherUnavailable("Weather source temporarily unavailable") from exc
