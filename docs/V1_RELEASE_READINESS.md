# UrbanTwinAI v1.0 Release Readiness Checkpoint

**Checkpoint date:** 2026-12-16  
**Repository:** `samyak1hub/UrbanTwinAI`  
**Product and production baseline:** `55bcd7443f419eac8adedab401948fd1914f2741`  
**Current main after security workflow merge:** `e2e11dbd5722fca304c153a155f33c97b34f7761`  
**Production:** https://urbantwinai.onrender.com

Use this checkpoint to continue the existing research prototype. Preserve its current architecture, evidence, and scientific limitations.

## Shipped and verified

- The spatial-controls mobile overflow fix is merged to `main` and deployed to Render at the product baseline.
- Post-merge GitHub Actions run [49857657789](https://github.com/samyak1hub/UrbanTwinAI/actions/runs/49857657789) passed the frontend quality/build, Python 3.12 backend, and Docker/browser regression jobs.
- Browser measurements on the live dashboard at 320, 390, 600, 1024, and 1440 CSS pixels found no document or spatial-control horizontal overflow. Responsive assertions are part of `tests/browser/map-test.cjs`.
- CodeQL analysis for Python and JavaScript/TypeScript is merged to `main` in [PR #175](https://github.com/samyak1hub/UrbanTwinAI/pull/175). Its CodeQL v4 scan, frontend quality/build, backend Python 3.12, Docker/browser regression, and project workflow checks all passed. The PR check reports no new alerts in code changed by that PR; this is not a repository-wide alert inventory.
- The product remains explicitly presented as a Nagpur research prototype. The README, model card, and module guidance state where outputs are simulated, modeled, illustrative, or incomplete.

## Scientific and product scope

- Traffic forecasts use SUMO-simulated observations. The current API artifact is the Random Forest `2.0.0-candidate`; its seed-2027 held-out evaluation reports 83.06% accuracy and 67.12% Macro F1, against 81.94% and 63.68% for persistence. These are simulation results and do not establish real-world forecasting accuracy.
- Environmental outputs are regional model products, not street-level observations. Flood, energy, satellite, and emergency features remain screening or scenario research tools, not operational forecasts, dispatch, or engineering assessments.
- The earlier LightGBM headline metrics in README describe a prior baseline, not the current API artifact.
- Do not change model promotion, simulation claims, or module labels without new reproducible evidence.

## Active gates and next actions

1. **Repository security inventory:** Review repository-wide code-scanning and dependency alerts in GitHub Security and triage any findings. The signed-in security overview was unavailable to the previous session, so do not record the repository-wide alert count as zero. CodeQL is now configured to run on main pushes, weekly, and on same-repository pull requests.
2. **Traffic external validation:** The Mhalgi comparison is deliberately blocked pending a surveyed mapping from observed signal phases to SUMO movements. No phase-level validation or calibration claim is supported until that mapping is supplied and independently checked. This is an external research dependency; keep Mhalgi analysis isolated from the production candidate.
3. **Release packaging:** Keep the quick-start, test instructions, model card, deployment guide, and data limitations aligned with the shipped artifacts before tagging v1.0.

## Working rule

Continue from the newest merged `main` commit and current CI evidence. Avoid rerunning completed analyses or replacing validated artifacts. Record new evidence with its commit, workflow run, and scope. A passing CI run validates software behavior; it does not validate real-world scientific accuracy.
