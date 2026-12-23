# Local development quick start

This guide runs the UrbanTwinAI backend and frontend directly on your computer. It does not require Docker, a Render service, or the optional Claude Code launch configuration.

## Prerequisites

- Python 3.10 or newer
- Node.js 22.12 or newer (with npm)
- Git

Check the installed versions:

```bash
python --version
node --version
npm --version
```

On Windows, use `py --version` if the `python` command is not available.

## 1. Clone the repository

```bash
git clone https://github.com/samyak1hub/UrbanTwinAI.git
cd UrbanTwinAI
```

## 2. Install backend dependencies

Create a virtual environment from the repository root.

**Linux and macOS (bash/zsh):**

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r backend/requirements.txt
```

**Windows (PowerShell):**

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
```

If PowerShell blocks script activation, these commands work without activating the environment.

## 3. Install frontend dependencies

Open a second terminal at the repository root, then run:

```bash
cd frontend
npm ci
```

## 4. Start the application

Keep the backend and frontend running in separate terminals.

**Terminal 1 — backend (run from the repository root):**

Linux/macOS:

```bash
URBANTWIN_CONFIG=config/urbantwin.json python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8001
```

Windows PowerShell:

```powershell
$env:URBANTWIN_CONFIG = "config/urbantwin.json"
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8001
```

**Terminal 2 — frontend (run from the `frontend` directory):**

Linux/macOS:

```bash
URBANTWIN_API=http://127.0.0.1:8001 npm run dev -- --host 127.0.0.1 --port 5174
```

Windows PowerShell:

```powershell
$env:URBANTWIN_API = "http://127.0.0.1:8001"
npm run dev -- --host 127.0.0.1 --port 5174
```

Open http://127.0.0.1:5174 in your browser. The backend health endpoint is http://127.0.0.1:8001/api/v1/health.

## 5. Run the included Testville demo

The synthetic Testville settings and data pack are already included in the repository at `config/testville.json` and `frontend/public/data/packs/testville/`. You do not need to generate or download the pack to try it.

Stop the running development servers, then restart them with the Testville configuration.

Backend (repository root):

Linux/macOS:

```bash
URBANTWIN_CONFIG=config/testville.json python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8001
```

Windows PowerShell:

```powershell
$env:URBANTWIN_CONFIG = "config/testville.json"
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8001
```

Frontend (from `frontend/`):

Linux/macOS:

```bash
URBANTWIN_CONFIG=config/testville.json URBANTWIN_API=http://127.0.0.1:8001 npm run dev -- --host 127.0.0.1 --port 5174
```

Windows PowerShell:

```powershell
$env:URBANTWIN_CONFIG = "config/testville.json"
$env:URBANTWIN_API = "http://127.0.0.1:8001"
npm run dev -- --host 127.0.0.1 --port 5174
```

Testville is synthetic demonstration data, not real-world observations. The traffic AI forecast is disabled for this pack until a model is trained for its roads.

### Optional: regenerate the demo pack

Only do this if you intentionally want to rebuild the synthetic files. The generator uses the Python standard library and writes the Testville pack and settings:

```bash
python scripts/generate_demo_city.py
```

Use `python` from the activated virtual environment on Linux/macOS, or `.\.venv\Scripts\python.exe scripts/generate_demo_city.py` in Windows PowerShell. The default seed makes the generated output reproducible; use `--seed` to choose another seed. See the script's `--help` output for other options.

## 6. Verify the setup

- Open the frontend URL and confirm that the dashboard loads.
- Open the backend health URL and confirm it returns a healthy status response.
- Check the backend terminal for startup errors if the health check fails.
- Check the frontend terminal if the dashboard cannot reach the API.

Optional checks from the repository root:

```bash
python -m pytest -v
```

From the `frontend/` directory:

```bash
npm run lint
npm run build
npm run test:unit
```

For deployment to Render or Vercel, see [DEPLOY.md](../DEPLOY.md). For the data-pack format and instructions for adding a real city, see [Adding a city](ADDING_A_CITY.md).
