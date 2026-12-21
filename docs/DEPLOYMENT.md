# Deploying RoadRisk AI (Render Backend + Vercel Frontend)

RoadRisk AI uses a static HTML/CSS/JS frontend (`frontend/`) and a read-only FastAPI backend (`backend/app/main.py`) backed by processed files already tracked in Git (`data/processed/`, `data/geospatial/`, `data/reference/`, and `data/web/`).

## Architecture in Production

```
Browser
  └── Vercel (static frontend/ + /api/* rewrite proxy)
        └── Render (FastAPI + uvicorn, reads processed files from repo)
```

Because `frontend/app.js` calls relative `/api/*` endpoints and uses hash routes (`#/overview`, `#/districts`, etc.), proxying `/api/*` through `vercel.json` avoids CORS issues and requires **zero changes to frontend JS**.

---

## Step 1: Deploy Backend on Render

1. Push your latest changes (including `render.yaml`, `requirements-render.txt`, and `backend/app/main.py`) to GitHub.
2. In [Render](https://render.com), choose **New → Blueprint** and select this repository — Render will auto-detect `render.yaml`.
   - *Manual alternative (Web Service)*:
     - **Runtime**: Python (`3.11.11`)
     - **Build Command**: `pip install --upgrade pip && pip install -r requirements-render.txt`
     - **Start Command**: `uvicorn backend.app.main:app --host 0.0.0.0 --port $PORT`
     - **Health Check Path**: `/api/health`
3. Wait for deployment and copy your live Render URL, e.g.:
   `https://roadrisk-ai-api.onrender.com`
4. Verify:
   - `https://<your-render-url>/api/health` → `"status": "ok"` and `"map_layers_available": ["hospitals", "fuel", "rest_areas", "major_roads"]`
   - `https://<your-render-url>/docs` → interactive FastAPI Swagger UI

> **Note on Render Free Tier**: Free instances spin down after ~15 minutes of inactivity and take ~30–50 seconds to wake on the first request.

---

## Step 2: Deploy Frontend on Vercel

1. Open [vercel.json](../vercel.json) and replace:
   ```json
   "destination": "https://YOUR_RENDER_SERVICE_URL.onrender.com/api/:path*"
   ```
   with your actual Render service URL, e.g.:
   ```json
   "destination": "https://roadrisk-ai-api.onrender.com/api/:path*"
   ```
2. Commit and push `vercel.json` (and your updated `frontend/` files).
3. In [Vercel](https://vercel.com), choose **Add New → Project**, import this repository, and keep defaults:
   - **Framework Preset**: Other (auto-detected via `vercel.json`)
   - **Output Directory**: `frontend` (already configured in `vercel.json`)
   - **Build Command**: *(empty)*
4. Click **Deploy**.
5. *(Optional)* Back on Render, set environment variable `CORS_ORIGINS` to your Vercel URL (e.g. `https://roadrisk-ai.vercel.app`) if you also want direct browser requests to the Render URL outside the Vercel proxy.

---

## Step 3: Post-Deploy Checklist

- [ ] `https://<your-vercel-url>/` loads the editorial warm-paper Overview page with the masthead showing `API v0.2`.
- [ ] `Districts` map renders Tamil Nadu polygons and updates dossiers on click.
- [ ] `Infrastructure` toggles `Major roads`, `Hospitals`, `Fuel stations`, and `Rest areas` cleanly.
- [ ] `Black Spots`, `Heavy Vehicles`, `Interventions`, and `Methodology` all load live API data.
- [ ] Open browser DevTools → Console has zero errors.

## Files Added / Updated for Deployment

| File | Purpose |
|---|---|
| `render.yaml` | Render Blueprint defining the Python FastAPI web service and health check |
| `requirements-render.txt` | Slim runtime-only dependencies for fast Render builds |
| `vercel.json` | Static `frontend/` hosting, security/cache headers, and `/api/*` rewrite proxy |
| `backend/app/main.py` | Optional `CORS_ORIGINS` middleware (comma-separated env var) |
| `docs/DEPLOYMENT.md` | This step-by-step deployment guide |
