# PharmaLead AI — hackathon prototype

A working, local lead-management prototype built from the PharmaLead AI Glass Edition, with a matching dark glass workspace and animated scientific imagery, inspired by the JNNCE healthcare problem statement. It consolidates synthetic leads, scores them with explainable rules, suggests a representative, flags duplicates and follow-ups, and visualizes a pipeline.

## Run locally

Requires **Python 3.9+**, no external packages. On Windows, double-click `START-WINDOWS.bat`, keep the window open, and visit http://localhost:8000. Alternatively, open a terminal in this folder:

```bash
python3 server.py
```

Open http://localhost:8000. Set `PORT` to change the port. Data persists in `pharmalead.db`, created and seeded on first run. Delete that file while the server is stopped to reset the sample data. To retain data from an earlier version, stop both servers and copy its `pharmalead.db` into this folder before starting. Do not commit a database containing real data. All seeded names, organizations and data are fictional; no external dataset is used. The landing-page DNA artwork and workspace backdrop in `assets/` were AI-generated specifically for this project. The video-like motion uses CSS animation applied to still images and layered decorative elements; no prerecorded video is included. The animation honors the device's reduced-motion setting. The seed is for demonstration, not model training. Add `.gitignore` before publishing (included).

## Basic security

This version includes basic browser response protections and spreadsheet-formula escaping but deliberately has no login. Anyone with the URL can read or modify all records; it is not suitable for real or confidential healthcare data. See `SECURITY.md`.

## Share the demo

See `HOW-TO-SHARE.md` for step-by-step instructions to publish a public link or temporarily use the demo on another device on the same Wi-Fi. No public deployment is created automatically. The prototype has no login, and hosted SQLite storage is temporary; use fictional data only.

## Demo flow

1. Start on the animated landing page and click **Launch workspace**. Explore overview metrics, pipeline, and attention alerts. Click a lead to inspect factors and next action.
2. Add a lead and select consent and automatic assignment. Re-enter the same name and organization to see duplicate detection.
3. In the lead details, review scoring and assignment rationale, assign the recommended representative, and change the stage. The dashboard and activity log update.
4. Use Leads to search, filter, export and import CSV. Import requires `name,organization,type,territory,interest,source,intent`; optional fields are `engagement` (0–4), `value` (INR integer), `consent` (true/false), and `notes`. Invalid rows and exact name+organization duplicates are skipped.
5. Open **Copilot** to select a lead, review a rule-based next action, and edit/copy a template email draft. Promotional drafts are held when consent is absent; use the lead details to record or revoke consent. No email is sent.
6. Review Opportunities, Representatives, and **Insights**. Filter by territory to explore overall win rate (won / all leads) and closed-lead win rate (won / won + lost). Sample follow-up flags use the last-updated date and a seven-day threshold.
7. Open **Privacy & compliance** for the demo controls and production limitations. The badge is not a certification.

## What is implemented / important limitations

* Qualification is a **deterministic heuristic**, not a trained ML model: organization fit (20), purchase intent (25), engagement (20), estimated value (15), and territory coverage (10), for a maximum of 90. High is >=70, medium >=50, otherwise low. Each factor is shown to the user. The conversion indicator is a transformed score, **not a statistically validated probability**.
* Assignment is rule-based: territory match 45, product expertise 35 and workload up to 20. This demo does not verify actual availability, capacity, prior relationships or proximity. Assignment happens on request, with an activity log; no external notification is sent.
* Summaries and next actions are **templates**, not generative AI or an LLM. No external API, web enrichment, business-card OCR, external CRM integration or automatic email is connected.
* Consent is recorded or revoked through lead details and a warning is displayed; consent changes are logged locally. The demo requires the user to confirm that appropriate consent was actually obtained; there is no independent verification and no outreach functionality. This prototype has **no authentication, RBAC, encryption, privacy safeguards or full audit coverage** and is not suitable for real patient/lead data or production use. Use only synthetic data. Duplicate detection is exact, case-insensitive name plus organization; it is not fuzzy matching.
* Opportunity values are user-entered estimates. Analytics and conversion indicator are not business forecasts. The seven-day stale rule is based on the last update, not a real follow-up schedule. Seed dates are fixed; they may age over time.
* This is a single-machine SQLite demo, not a scalable or hardened deployment. The user must create and publish the required GitHub repository themselves; this project does not publish it automatically. Capture screenshots or a demo video separately.

## Architecture

```text
Browser (HTML / CSS / vanilla JS)
       | JSON REST
Python standard-library HTTP server
       | scoring + matching + recommendation rules
SQLite (lead records + activity events)
```

Files: `index.html`, `styles.css`, `motion.css`, `app.js` (frontend, vanilla JavaScript and CSS; not React/Tailwind/Framer Motion); `assets/life-sciences-hero.png` (AI-generated landing art); `server.py` (API, rule engine, schema, sample data); `pharmalead.db` (runtime-generated SQLite database).

## API

All request/response bodies are JSON. No authentication is implemented. POST and PATCH requests must include an Origin matching the request Host as a browser CSRF precaution; this does not prevent direct API abuse.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/leads` | Lead list, scores, factors, assignment match and recommendations |
| POST | `/api/leads` | Create lead; returns 409 on exact duplicate |
| POST | `/api/leads/{id}/assign` | Assign top rule-based match |
| PATCH | `/api/leads/{id}` | Update stage, e.g. `{ "stage": "Qualified" }`, or consent, e.g. `{ "consent": true }` |
| GET | `/api/reps` | Representative profiles and active workloads |
| GET | `/api/audit/{id}` | Recorded lead creation, assignment, consent and stage events |

`POST /api/leads` example:
```json
{"name":"Dr. Example", "organization":"Example Clinic", "type":"Clinic", "territory":"Bengaluru", "interest":"Cardiology", "source":"Website", "intent":"Demo request", "engagement":2, "value":500000, "consent":true, "auto_assign":true}
```

## Suggested division of work for four members

1. **Frontend & UX:** dashboard, responsive design, capture flow and accessibility.
2. **Backend & data:** APIs, validation, database schema, imports and deployment.
3. **Intelligence:** replace heuristics with evaluated ML, implement duplicate matching, explainability and a grounded LLM assistant.
4. **Analytics, compliance & pitch:** funnel metrics, consent/RBAC design, testing, documentation and demo presentation.

Before submission, create a **public GitHub repository**, push the complete source and README, add screenshots/video, cite any third-party sources you add, and never commit keys or real personal data. For production, add authentication/RBAC, encryption, comprehensive audit trails, consent lifecycle, input validation, secure deployment and review by compliance experts.
