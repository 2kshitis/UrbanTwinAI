"""City-level modeled air quality, not station observations or Indian AQI."""
import copy
import json
import logging
import math
import threading
import time
from datetime import datetime, timezone
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import urlopen

from ai_engine.config import city

FIELDS = ('pm2_5', 'pm10', 'carbon_monoxide', 'nitrogen_dioxide', 'sulphur_dioxide', 'ozone')
URL = 'https://air-quality-api.open-meteo.com/v1/air-quality?' + urlencode(dict(latitude=city()['latitude'], longitude=city()['longitude'], hourly=','.join(FIELDS), domains='cams_global', timezone='GMT', forecast_days=1))

class AirQualityService:
    def __init__(self, fetch=None, clock=time.monotonic):
        self.fetch = fetch or self._fetch
        self.clock = clock
        self.lock = threading.Lock()
        self.last_good = None
        self.last_good_at = None
        self.expires = 0
        self.retry_at = 0
        self.max_stale_seconds = 1800

    @staticmethod
    def _fetch():
        with urlopen(URL, timeout=8) as response:
            raw = response.read(262145)
        if len(raw) > 262144:
            raise ValueError('Oversized response')
        return json.loads(raw)

    @staticmethod
    def normalize(data):
        lat, lon = float(data['latitude']), float(data['longitude'])
        if not math.isfinite(lat) or not math.isfinite(lon) or abs(lat-city()['latitude'])>0.5 or abs(lon-city()['longitude'])>0.5 or data['utc_offset_seconds'] != 0:
            raise ValueError('Invalid grid or timezone')
        hourly = data['hourly']
        times = [datetime.fromisoformat(t) for t in hourly['time']]
        if not 1 <= len(times) <= 48 or any(t.tzinfo is not None for t in times) or any(b <= a for a,b in zip(times,times[1:])):
            raise ValueError('Invalid timestamps')
        series = {}
        for field in FIELDS:
            values = hourly[field]
            if data['hourly_units'][field] != 'μg/m³' or len(values) != len(times):
                raise ValueError('Invalid units or length')
            if any(v is not None and (type(v) not in (int,float) or not math.isfinite(v) or v < 0) for v in values):
                raise ValueError('Invalid concentration')
            series[field] = values
        if not any(v is not None for values in series.values() for v in values):
            raise ValueError('No available concentrations')
        return dict(status='available', source='Open-Meteo / CAMS global', source_type='modeled', spatial_resolution_km=45, observed=False, stale=False, freshness='fresh', cache_age_seconds=0, retrieved_at=datetime.now(timezone.utc).isoformat(), model_initialized_at=None, latitude=lat, longitude=lon, unit='μg/m³', times=[t.replace(tzinfo=timezone.utc).isoformat() for t in times], pollutants=series)

    def _snapshot(self, now, stale):
        result = copy.deepcopy(self.last_good)
        result['stale'] = stale
        result['freshness'] = 'stale' if stale else 'fresh'
        result['cache_age_seconds'] = max(0, int(now - self.last_good_at))
        if stale:
            result['freshness_notice'] = 'Provider unavailable; showing the last retrieved modeled forecast.'
        return result

    @staticmethod
    def _unavailable():
        return dict(status='unavailable', source='Open-Meteo / CAMS global', source_type='modeled', observed=False, pollutants={}, reason='Provider unavailable or invalid payload')

    def get(self):
        with self.lock:
            now = self.clock()
            if self.last_good is not None and now < self.expires:
                return self._snapshot(now, stale=False)
            if now < self.retry_at:
                if self.last_good is not None and now - self.last_good_at <= self.max_stale_seconds:
                    return self._snapshot(now, stale=True)
                return self._unavailable()
            try:
                self.last_good = self.normalize(self.fetch())
                self.last_good_at = now
                self.expires = now + 900
                self.retry_at = 0
                return self._snapshot(now, stale=False)
            except (OSError, ValueError, TypeError, KeyError, OverflowError) as exc:
                delay = 900 if isinstance(exc, HTTPError) and exc.code == 429 else 60
                self.retry_at = now + delay
                logging.getLogger(__name__).warning(
                    'Air-quality provider unavailable: %s', type(exc).__name__
                )
                if self.last_good is not None and now - self.last_good_at <= self.max_stale_seconds:
                    return self._snapshot(now, stale=True)
                return self._unavailable()
