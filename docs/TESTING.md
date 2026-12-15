# UrbanTwinAI Automated Testing

## Testing Framework

UrbanTwinAI uses pytest for automated unit and
FastAPI integration testing.

## Test Coverage Areas

- Model integrity and metadata
- Traffic scenario predictions
- Prediction probabilities
- Individual road forecasts
- Missing road handling
- Input validation
- Forecast boundaries
- Cache correctness
- Concurrent cache access
- Numerical safety
- API endpoint integration

## Regression Results

| Environment | Passed | Duration |
|---|---:|---:|
| Local regression | 53/53 | 5.99 seconds |
| Local CI simulation | 53/53 | 5.86 seconds |
| Remote GitHub Actions | 53/53 | 3.59 seconds |
| Docker Python 3.14.10 | 53/53 | 10.75 seconds |
| Final remote CI - Python 3.12 | 53/53 | 4.268 seconds |
| Final remote CI - Python 3.14 | 53/53 | 2.959 seconds |

Remote failures: 0
Remote errors: 0
Remote skipped tests: 0

## Continuous Integration

Workflow:
.github/workflows/traffic-regression.yml

Verified application commit: b5b5b68

Verified branch: phase6-ci-validation

GitHub Actions run:
https://github.com/samyak1hub/UrbanTwinAI/actions/runs/46909569902

## Running Tests

Install development dependencies:

    python -m pip install -r requirements-dev.txt

Run regression tests:

    python -m pytest -v

Generate a machine-readable test report:

    python -m pytest --junitxml=regression-results.xml

## Evidence

Original test reports are available in:

docs/benchmarks/testing/

## Known Limitations

- Python 3.12 regression testing is verified.
- Python 3.14.10 inference regression testing is verified.
- Full model training compatibility is not established.
- Starlette reports a non-blocking httpx deprecation warning.
- Local automated Chromium browser testing is established.
- Browser regression testing is integrated into remote CI.
- Passing regression tests does not establish real-world
  forecasting accuracy.


## Automated Browser Testing

Browser tests are maintained in `tests/browser/`.

Install dependencies:

    cd tests/browser
    npm ci
    npx playwright install chromium

Linux environments may additionally require:

    npx playwright install-deps chromium

Start the application separately on port 8081.

Run all browser tests:

    npm test

Use a different application URL:

    URBANTWINAI_BASE_URL=http://127.0.0.1:8000 npm test

The suite includes smoke, AI interaction, 3D map
and responsive layout tests.

The responsive script fails when horizontal page overflow
or JavaScript errors are detected.

See [Frontend Performance](FRONTEND_PERFORMANCE.md)
for results, evidence and known limitations.


## Final Remote CI Validation

Validated on December 2, 2026.

- Backend Python 3.12: 53/53 passed.
- Backend Python 3.14: 53/53 passed.
- Total backend test executions: 106/106.
- Frontend lint, TypeScript checks and production build: passed.
- Docker build and container health checks: passed.
- Automated browser suites: 4/4 passed.
- Responsive layout assertions: 30/30 passed.
- Reported JavaScript and API errors: zero.
- GitHub Actions job annotations: zero.

The Docker browser regression ran with a 512 MiB
memory limit and one CPU.

### Preserved Evidence

- [Python 3.12 report](benchmarks/ci-final/python-3.12-results.xml)
- [Python 3.14 report](benchmarks/ci-final/python-3.14-results.xml)
- [Browser regression report](benchmarks/ci-final/browser-regression.txt)
- [Workflow results](benchmarks/ci-final/workflow-results.json)

### Browser Testing Limitations

Seven external OpenStreetMap tile requests were aborted
during the remote browser smoke test. The cause has not
been independently established.

Responsive assertions verify horizontal page overflow
and JavaScript errors at five viewport widths.

Full accessibility, visual map accuracy and real-world
traffic forecasting accuracy are not established by
these regression tests.

## Latest regression validation

Validated on December 15, 2026, on commit `98351c63823fcc95857321c0d3c009832aa92af6`.

- Backend Python 3.12: 114 passed, with 1 deprecation warning.
- Frontend ESLint, unit tests, TypeScript validation, and production build: passed.
- Docker production build and startup: passed.
- Browser regression suite: passed.
- [GitHub Actions run 501](https://github.com/samyak1hub/UrbanTwinAI/actions/runs/49529254973).

The warning is from Starlette's test client about using `httpx`. It did not fail the test run. This validation checks application behavior and does not establish real-world traffic forecasting accuracy.

