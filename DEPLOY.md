# Putting UrbanTwin AI online (Render or Vercel)

## Which one to use

| | Render | Vercel |
|---|---|---|
| What it can host | **The whole app**: dashboard and Python API in one Docker service | **Only the dashboard**. The Python API is too large for Vercel (its packages and models are well over Vercel's 500 MB function limit) |
| Setup | One service, mostly automatic (`render.yaml` is included) | Needs the API on Render anyway, then the dashboard on Vercel |
| Recommended | ✅ Yes | Only if you specifically want the dashboard on a Vercel address |

**Short version: use Render.** Option B (Vercel) is only for putting the dashboard on Vercel and pointing it at the Render API.

---

## Updating the existing Render service

The existing service follows main. Review the diff, run the frontend build and unit tests, and push a fast-forward update. Check the deployed commit in Render, then verify / and /api/v1/health. Keep the previous live deploy available for rollback. Skip the new repository and service setup below.

## New installations only

Render and Vercel both deploy from a Git repository.

1. Unzip the project and open a terminal in the unzipped folder.
2. Create an **empty** repository on GitHub (no README, no .gitignore), for example `urbantwinai`.
3. Run:

```bash
git init
git add .
git commit -m "UrbanTwin AI"
git branch -M main
git remote add origin https://github.com/YOUR-NAME/urbantwinai.git
git push -u origin main
```

Check that GitHub now shows `models/traffic/random_forest.joblib` (about 17 MB). The traffic AI needs it.

> Review the included Actions workflows before enabling them on a new repository. Preserve existing CI settings on upgrades.

---

## Option A: Render (whole app, recommended)

### A1. Create the service

**Easiest (Blueprint):**

1. Sign in at [dashboard.render.com](https://dashboard.render.com) and connect your GitHub account.
2. Click **New → Blueprint** and pick your repository.
3. Render reads `render.yaml` and shows one web service called `urbantwinai`. Click **Apply**.

**Or by hand:** click **New → Web Service**, pick the repository, and set:

| Setting | Value |
|---|---|
| Language / Runtime | **Docker** |
| Branch | `main` |
| Dockerfile path | `./Dockerfile` |
| Docker build context | `.` |
| Health check path | `/api/v1/health` |
| Instance type | Free (or Starter, see below) |
| Environment variable | `URBANTWIN_CONFIG` = `config/urbantwin.json` |

### A2. Wait for the first build

The first build takes roughly 10–15 minutes. It installs Python and Node packages, builds the dashboard, and packs everything into one image. When the log says the service is live, open the address Render gives you, for example `https://urbantwinai.onrender.com`.

Check it works:

- `https://YOUR-APP.onrender.com/api/v1/health` should return `{"status": ...}`
- The dashboard opens at the main address.

### A3. Good to know

- **Free plan sleeps** after about 15 minutes with no visitors. The next visit takes about a minute to wake up, and some panels may say "unavailable" until it has. Refresh after a minute. The paid **Starter** plan doesn't sleep.
- **Memory:** the app is tuned to run in 512 MB (the free plan's limit). If the logs show it running out of memory, switch to a plan with more.
- **Updates:** every `git push` to `main` rebuilds and redeploys automatically.

### A4. Show the demo city (Testville) instead of Nagpur

1. In Render, open the service → **Environment**.
2. Change `URBANTWIN_CONFIG` to `config/testville.json` and save.
3. Render rebuilds and redeploys (or click **Manual Deploy → Deploy latest commit**).

The city is chosen when the app is **built**, so a setting change always needs a rebuild. Change it back to `config/urbantwin.json` for Nagpur.

---

## Option B: Dashboard on Vercel, API on Render

1. **Deploy the API on Render first** (Option A). Note its address, for example `https://urbantwinai.onrender.com`.
2. **Edit `vercel.json`** in the project. Replace `YOUR-RENDER-APP` with your Render address:

```json
"destination": "https://urbantwinai.onrender.com/api/:path*"
```

   Commit and push the change.

3. Sign in at [vercel.com](https://vercel.com), click **Add New → Project** and import the repository.
4. Leave **Root Directory** as the repository root (`./`). Leave **Framework Preset** on *Other*. The build commands come from `vercel.json`, so don't change them.
5. Click **Deploy**. You'll get an address like `https://urbantwinai.vercel.app`.

How it works: Vercel serves the dashboard and map data files, and forwards every `/api/...` request to Render. Browsers only ever talk to Vercel, so no extra security (CORS) setup is needed.

**Demo city on Vercel:** set `URBANTWIN_CONFIG` = `config/testville.json` in **both** places: Vercel (Project → Settings → Environment Variables, then redeploy) and Render. They must match, or the dashboard and API will be for different cities.

The Render free plan still sleeps, so the first visit after a quiet period may show "unavailable" panels for about a minute.

---

## Settings you can change

| Variable | Where | What it does |
|---|---|---|
| `URBANTWIN_CONFIG` | Render (and Vercel, for option B) | Which city settings file to use, relative to the project root. `config/urbantwin.json` = Nagpur, `config/testville.json` = demo city |
| `EMERGENCY_RESEARCH_TOKEN` | Render, optional | Turns on saving simulated emergency incidents to the server database. Leave it unset unless you need it. Without it, incidents are kept in each visitor's browser |

`PORT` is set by Render automatically; don't add it yourself.

---

## If something goes wrong

| What you see | Likely cause and fix |
|---|---|
| Build fails at `npm ci` or `pip install` | Usually temporary. **Manual Deploy → Clear build cache & deploy** |
| "Traffic AI unavailable" / forecast panels empty | `models/traffic/random_forest.joblib` didn't reach GitHub. Run `git add -f models/traffic/random_forest.joblib`, commit and push |
| Service restarts and logs mention memory | 512 MB isn't enough under your traffic; choose a bigger instance |
| Everything says "unavailable" right after opening | Free plan was asleep; wait a minute and refresh |
| On Vercel, the map loads but numbers don't | `vercel.json` still says `YOUR-RENDER-APP`, or the Render service is down |
| Wrong city shows up | `URBANTWIN_CONFIG` differs between build and run, or between Vercel and Render. Set it the same everywhere and redeploy |

## Running the production version on your own computer (optional)

With [Docker Desktop](https://www.docker.com/products/docker-desktop/) installed:

```bash
docker build -t urbantwinai .
docker run -p 8000:8000 urbantwinai
```

Then open http://localhost:8000. For the demo city:

```bash
docker build --build-arg URBANTWIN_CONFIG=config/testville.json -t urbantwinai-testville .
docker run -p 8000:8000 urbantwinai-testville
```

For running the development version (two servers, live reload), see the Quick Start in `README.md`. For adding another city's data, see `docs/ADDING_A_CITY.md`.

