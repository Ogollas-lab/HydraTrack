# Maji‑Metric (HydraTrack)

Integrated Monitoring & Evaluation for water assets, with geofenced site reporting, photo evidence, and executive dashboards.

## Prerequisites
- Node.js 18+ and npm
- PostgreSQL 14+ with PostGIS extension
- Optional: Cloudinary (image storage), SMS provider

## Environment
Create a `.env` file:

```
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DBNAME
JWT_SECRET=your-strong-secret
PORT=3000
NODE_ENV=development

# Cloudinary (optional; enables uploads)
CLOUDINARY_URL=cloudinary://API_KEY:API_SECRET@cloud_name

# SQL selection
USE_CUSTOM_SQL=true

# Seed overrides (optional)
ADMIN_EMAIL=admin@nwhsa.go.ke
ADMIN_PASSWORD=Admin@123
```

## Install
```
npm install
```

## Database Setup
- Option B (recommended; full production SQL with UUIDs):
  - Ensure `USE_CUSTOM_SQL=true`
  - Run:
    ```
    npm run db:setup
    npm run db:seed
    ```
  - Seed creates:
    - Admin user (email/password from env or defaults)
    - Demo project at Nairobi with PostGIS coordinates

- Option A (legacy int IDs; fallback):
  - Set `USE_CUSTOM_SQL=false`
  - Run `npm run db:setup`

## Run
- Backend API:
  ```
  npm start
  ```
  - http://localhost:3000
  - Health: `/health`
  - Public map: `/api/public/map`

- Frontend (Vite React):
  ```
  cd frontend
  npm install
  npm run dev
  ```
  - http://localhost:5173 (proxies `/api` to backend)

## Core Features
- Geofence proof‑of‑presence
  - Category‑based radius (DAM/DYKE 1000m, PAN/TREATMENT 500m, BOREHOLE/PIPELINE 300m, else 200m)
  - Haversine distance calculation with PostGIS coordinates
  - Violations receive explicit distance feedback

- Site reports and photo evidence
  - Insert report with `engineer_location` geography
  - Upload photos (Cloudinary) with `photo_location` geography
  - Updates project completion; audit logging

- Executive dashboards
  - Map markers from `projects.coordinates`
  - Summary/financial analytics via SQL views
  - Public transparency endpoint for read‑only map

## API Quick Reference
- Auth
  - POST `/api/auth/login` → `{ email, password }` → JWT

- Reports
  - POST `/api/reports/submit`
    ```
    {
      "projectId": "<UUID>",
      "latitude": -1.2921,
      "longitude": 36.8219,
      "progress": 25,
      "comments": "Concrete poured",
      "workPlanned": "Formwork removal",
      "labourCount": 18
    }
    ```
    - Requires valid JWT
    - Geofence verified before insert

- Milestones
  - GET `/api/milestones/project/:projectId`
  - POST `/api/milestones/project/:projectId`
    ```
    {
      "milestone_name": "Spillway Construction",
      "description": "Reinforced concrete spillway",
      "planned_start_date": "2025-03-01",
      "planned_end_date": "2025-04-15",
      "weight_percentage": 15,
      "is_critical": true
    }
    ```
  - PATCH `/api/milestones/:milestoneId/complete`

- Dashboard
  - GET `/api/dashboard/map-data`
  - GET `/api/dashboard/summary`
  - GET `/api/public/map` (no auth)

## PostGIS Coordinates
- Insert project with coordinates:
  ```
  INSERT INTO projects (
    project_code, project_name, category_id, coordinates, county, status
  ) VALUES (
    'NWHSA/DEMO/001', 'Demo Pipeline Project', <category_id>,
    ST_SetSRID(ST_MakePoint(36.8219, -1.2921), 4326)::geography,
    'Nairobi', 'ONGOING'
  );
  ```

## Troubleshooting
- Invalid URL during setup/seed:
  - Fix `DATABASE_URL` in `.env` (no placeholders)
- Empty map:
  - Ensure projects exist with `coordinates`
  - Backend reachable at port 3000; frontend proxies to `/api`
- Photo upload errors:
  - Set `CLOUDINARY_URL` or skip uploads in dev

## Structure
- Backend: routes, middleware, utils, services
- Frontend: Vite React in `/frontend`
- SQL: production schema in `/sql`

## Security
- JWT auth for protected endpoints
- Helmet, rate limiting, CORS for dev origins

