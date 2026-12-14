import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend.app.main import app

class EnvironmentApiTests(unittest.TestCase):
    def test_available(self):
        payload = {'status':'available','source_type':'modeled','observed':False,'pollutants':{'pm2_5':[12]}}
        with patch('backend.app.routers.environment.service.get', return_value=payload):
            response = TestClient(app).get('/api/v1/environment/air-quality')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), payload)
        self.assertEqual(response.headers['cache-control'], 'no-store')

    def test_stale_cached_snapshot_remains_explicitly_available(self):
        payload = {'status':'available','source_type':'modeled','observed':False,'stale':True,'freshness':'stale','pollutants':{'pm2_5':[12]}}
        with patch('backend.app.routers.environment.service.get', return_value=payload):
            response = TestClient(app).get('/api/v1/environment/air-quality')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()['stale'])
        self.assertEqual(response.json()['freshness'], 'stale')

    def test_unavailable(self):
        with patch('backend.app.routers.environment.service.get', return_value={'status':'unavailable','pollutants':{}}):
            response = TestClient(app).get('/api/v1/environment/air-quality')
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.headers['retry-after'], '60')
        self.assertEqual(response.json()['pollutants'], {})

    def test_forecast_replay(self):
        response = TestClient(app).get('/api/v1/environment/forecast/replay')
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload['mode'], 'historical_replay')
        self.assertEqual(payload['source'], 'CAMS EAC4')
        self.assertIs(payload['operational_validated'], False)
        self.assertIs(payload['observed'], False)
        rows = payload['predictions']
        self.assertEqual(len(rows), 4)
        self.assertEqual({(r['pollutant'], r['horizon_hours']) for r in rows}, {(p,h) for p in ('pm2_5','pm10') for h in (3,6)})
        for row in rows:
            for key in ('prediction','reference','persistence'):
                self.assertTrue(0 <= row[key] < float('inf'))
        self.assertIn('No live inference', payload['limitations'])

    def test_replay_dates(self):
        client = TestClient(app)
        url = '/api/v1/environment/forecast/replay'
        dates = client.get(url).json()['available_dates']
        self.assertEqual(len(dates), 7)
        self.assertEqual(dates, sorted(set(dates)))
        for date in dates:
            response = client.get(url, params={'date': date})
            self.assertEqual(response.status_code, 200)
            payload = response.json()
            self.assertTrue(payload['issue_time_utc'].startswith(date+'T'))
            self.assertEqual(len(payload['predictions']), 4)
            self.assertFalse(payload['operational_validated'])
        self.assertEqual(client.get(url, params={'date':'2025-01-01'}).status_code, 404)

    def test_environment_traffic(self):
        url = '/api/v1/intelligence/environment-traffic'
        frame = {'status':'ready','observed_roads':10,'distribution':{'Free Flow':7,'Heavy':3},'forecast_minute':65}
        with patch('ai_engine.traffic.inference.predict_frame', return_value=frame):
            response = TestClient(app).get(url)
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertFalse(payload['real_world_validated'])
        self.assertFalse(payload['traffic']['real_time_traffic'])
        self.assertEqual(payload['traffic']['simulated_roads'], 10)
        self.assertEqual(payload['environment']['mode'], 'historical_replay')
        self.assertEqual(payload['mode'], 'hypothetical_simulation')

    def test_environment_traffic_invalid(self):
        client = TestClient(app)
        url = '/api/v1/intelligence/environment-traffic'
        self.assertEqual(client.get(url, params={'traffic_scenario':'invalid'}).status_code, 400)
        self.assertEqual(client.get(url, params={'date':'2025-01-01'}).status_code, 404)
        self.assertEqual(client.get(url, params={'minute':240}).status_code, 422)
        with patch('ai_engine.traffic.inference.predict_frame', return_value={'status':'unavailable'}):
            self.assertEqual(client.get(url).status_code, 503)
