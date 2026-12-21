from fastapi import APIRouter, Response, HTTPException
from ai_engine.environment.air_quality import AirQualityService

router = APIRouter(prefix='/api/v1/environment', tags=['environment'])
service = AirQualityService()

@router.get('/air-quality')
def air_quality(response: Response):
    result = service.get()
    response.headers['Cache-Control'] = 'no-store'
    if result['status'] == 'unavailable':
        response.status_code = 503
        response.headers['Retry-After'] = '60'
    return result


REPLAY = {"2024-07-01":[33.119,34.3855,36.5799,31.2397,30.3107,36.5799,46.328,50.1047,51.6204,45.6196,46.5391,51.6204],"2024-08-01":[27.0928,19.9802,28.605,28.2521,17.1494,28.605,37.4735,28.6177,39.8427,39.8343,26.6064,39.8427],"2024-09-01":[28.0556,26.823,28.2537,25.4254,27.7428,28.2537,38.2109,37.6895,39.4484,37.9025,39.2824,39.4484],"2024-10-01":[58.9978,40.9929,69.8774,38.5824,13.1781,69.8774,79.1941,58.0076,99.0017,51.4585,18.5515,99.0017],"2024-11-01":[127.1281,119.0474,141.8293,60.1369,46.3916,141.8293,176.227,167.9055,200.1943,82.8868,65.1318,200.1943],"2024-12-01":[88.0316,85.4425,94.5171,50.6915,47.9221,94.5171,128.3986,119.9844,132.7157,73.6763,67.4686,132.7157],"2024-12-30":[116.8872,111.2037,118.7086,60.4073,78.226,118.7086,171.2108,157.3012,167.9714,84.4831,110.7061,167.9714]}

@router.get('/forecast/replay')
def forecast_replay(date: str = '2024-12-30'):
    if date not in REPLAY:
        raise HTTPException(status_code=404, detail='Historical date unavailable')
    values = REPLAY[date]
    predictions = [dict(pollutant=p, horizon_hours=h, prediction=values[i*3], reference=values[i*3+1], persistence=values[i*3+2]) for i,(p,h) in enumerate((('pm2_5',3),('pm2_5',6),('pm10',3),('pm10',6)))]
    return dict(mode='historical_replay', source='CAMS EAC4', operational_validated=False, observed=False, issue_time_utc=date+'T00:00:00+00:00', grid=dict(latitude=21,longitude=78.75), unit='μg/m³', predictions=predictions, available_dates=sorted(REPLAY), limitations='Precomputed historical examples; reference is reanalysis, not station observations. No live inference.')


# Reuse the bounded fetch/cache lifecycle, with weather-specific validation.
class WeatherService(AirQualityService):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.primary_retry_at = 0
        self.last_good = None
        self.last_good_at = 0

    def get(self):
        import copy
        import logging
        from urllib.error import HTTPError
        with self.lock:
            now = self.clock()
            if self.cached is not None and now < self.expires:
                return copy.deepcopy(self.cached)
            try:
                try:
                    if now < self.primary_retry_at:
                        raise ValueError('Primary cooling down')
                    self.cached = self.normalize(self.fetch())
                except (OSError, ValueError, TypeError, KeyError, OverflowError) as primary:
                    if isinstance(primary, HTTPError) and primary.code == 429:
                        self.primary_retry_at = self.clock() + 900
                    logging.getLogger(__name__).warning('Primary weather failure: %s', type(primary).__name__)
                    self.cached = self._fallback()
                self.last_good = copy.deepcopy(self.cached)
                self.last_good_at = self.clock()
                self.expires = self.clock() + 900
            except (OSError, ValueError, TypeError, KeyError, OverflowError) as exc:
                rate_limited = isinstance(exc, HTTPError) and exc.code == 429
                logging.getLogger(__name__).warning('Regional weather failure: %s: %s', type(exc).__name__, str(exc)[:200])
                self.expires = self.clock() + (900 if rate_limited else 60)
                self.cached = dict(status='unavailable', source='Open-Meteo / MET Norway', observed=False)
                if self.last_good is not None and self.clock() - self.last_good_at <= 1800:
                    self.cached['last_available_time'] = self.last_good['time']
            return copy.deepcopy(self.cached)

    @staticmethod
    def _fallback():
        import json
        from datetime import datetime, timezone
        from urllib.request import Request, urlopen
        from ai_engine.config import city
        url = f"https://api.met.no/weatherapi/locationforecast/2.0/compact?lat={city()['latitude']}&lon={city()['longitude']}"
        request = Request(url, headers={'User-Agent': 'UrbanTwinAI/1.0 (https://github.com/samyak1hub/UrbanTwinAI)'})
        with urlopen(request, timeout=5) as response:
            raw = response.read(1048577)
        if len(raw) > 1048576:
            raise ValueError('Oversized fallback response')
        payload = json.loads(raw)
        lon, lat = payload['geometry']['coordinates'][:2]
        props = payload['properties']
        now = datetime.now(timezone.utc)
        frames = [(datetime.fromisoformat(f['time'].replace('Z', '+00:00')), f) for f in props['timeseries']]
        stamp, frame = min(frames, key=lambda pair: abs((pair[0]-now).total_seconds()))
        if abs((stamp-now).total_seconds()) > 5400:
            raise ValueError('Fallback model time too distant')
        details = frame['data']['instant']['details']
        units = props['meta']['units']
        speed = details.get('wind_speed')
        next_hour_precipitation = frame.get('data', {}).get('next_1_hours', {}).get('details', {}).get('precipitation_amount')
        if units.get('precipitation_amount') != 'mm' or type(next_hour_precipitation) not in (int, float) or not 0 <= next_hour_precipitation <= 1000:
            next_hour_precipitation = None
        current = dict(time=stamp.astimezone(timezone.utc).replace(tzinfo=None).isoformat(), interval=3600,
                       temperature_2m=details.get('air_temperature') if units.get('air_temperature') == 'celsius' else None,
                       relative_humidity_2m=details.get('relative_humidity') if units.get('relative_humidity') == '%' else None,
                       wind_speed_10m=speed*3.6 if type(speed) in (int,float) and units.get('wind_speed') == 'm/s' else None,
                       wind_direction_10m=details.get('wind_from_direction') if units.get('wind_from_direction') == 'degrees' else None,
                       precipitation=None, precipitation_next_1h_mm=next_hour_precipitation)
        result = WeatherService.normalize(dict(latitude=lat, longitude=lon, utc_offset_seconds=0, current=current,
            current_units=dict(temperature_2m='°C', relative_humidity_2m='%', wind_speed_10m='km/h', wind_direction_10m='°', precipitation='mm', precipitation_next_1h_mm='mm')))
        result['source'] = 'MET Norway / Locationforecast'
        return result

    @staticmethod
    def _fetch():
        from urllib.parse import urlencode
        from urllib.request import urlopen
        from urllib.error import HTTPError
        import json
        import time
        from ai_engine.config import city
        url = 'https://api.open-meteo.com/v1/forecast?' + urlencode(dict(
            latitude=city()['latitude'], longitude=city()['longitude'], timezone='GMT', wind_speed_unit='kmh', temperature_unit='celsius', precipitation_unit='mm',
            current='temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,precipitation'))
        for attempt in range(2):
            try:
                with urlopen(url, timeout=5) as response:
                    raw = response.read(262145)
                break
            except OSError as exc:
                if attempt or (isinstance(exc, HTTPError) and exc.code < 500):
                    raise
                time.sleep(0.5)
        if len(raw) > 262144:
            raise ValueError('Oversized response')
        return json.loads(raw)

    @staticmethod
    def normalize(data):
        import math
        from datetime import datetime, timezone
        from ai_engine.config import city
        lat, lon = float(data['latitude']), float(data['longitude'])
        if not math.isfinite(lat) or not math.isfinite(lon) or abs(lat-city()['latitude'])>0.5 or abs(lon-city()['longitude'])>0.5 or data['utc_offset_seconds'] != 0:
            raise ValueError('Invalid grid or timezone')
        current = data['current']
        stamp = datetime.fromisoformat(current['time'])
        if stamp.tzinfo is not None:
            raise ValueError('Invalid time')
        fields = {'temperature_2m': ('°C', -100, 70), 'relative_humidity_2m': ('%', 0, 100),
                  'wind_speed_10m': ('km/h', 0, 500), 'wind_direction_10m': ('°', 0, 360),
                  'precipitation': ('mm', 0, 1000), 'precipitation_next_1h_mm': ('mm', 0, 1000)}
        values, units = {}, {}
        for key, (unit, low, high) in fields.items():
            value = current.get(key)
            if data['current_units'].get(key) != unit or (value is not None and (type(value) not in (int, float) or not math.isfinite(value) or not low <= value <= high)):
                value = None
            values[key], units[key] = value, unit
        if all(value is None for value in values.values()):
            raise ValueError('No weather values')
        interval = current.get('interval')
        if type(interval) is not int or not 0 < interval <= 3600:
            raise ValueError('Invalid interval')
        return dict(status='available', source='Open-Meteo', observed=False,
                    time=stamp.replace(tzinfo=timezone.utc).isoformat(),
                    interval_seconds=interval, values=values, units=units)

weather_service = WeatherService()

@router.get('/weather')
def weather(response: Response):
    result = weather_service.get()
    response.headers['Cache-Control'] = 'no-store'
    if result['status'] == 'unavailable':
        response.status_code = 503
        response.headers['Retry-After'] = '60'
        return result
    return result
