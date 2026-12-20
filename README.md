# Sproutly 
Live - https://sprtly.vercel.app/welcome/


Study planner, focus timer, Feynman Teach mode, and living isometric memory garden built by **Team Ragnarok** (**Shafayet Islam Shoroz** & **Ahmed Shahmir Riddo**).


- **Live:** https://sprtly.vercel.app
- **Stack:** Django 5.2 + React 19 / Vite 8 + Turso (libSQL) / SQLite

## Quick Local Setup

Open two terminals from the project root.

**Terminal 1 (Backend - Django):**
` .venv/bin/python manage.py migrate `
` .venv/bin/python manage.py runserver 127.0.0.1:8000 `

**Terminal 2 (Frontend - Vite):**
` cd frontend && npm install && npm run dev `

Open **http://localhost:5173** in your browser. (`http://127.0.0.1:8000` only serves the Django backend and legacy landing template.)


## Project Structure

- `garden/` — Django models, spaced-repetition services, ranking API, and migrations
- `frontend/src/App.jsx` — App shell, routing, per-page guided tours, and KPI views
- `frontend/src/components/GardenScene.jsx` — Isometric canvas garden (`public/tiles/iso_garden/`)
- `frontend/src/components/NestedWorkTree.jsx` — Vertical Subject -> Chapter -> Task tree
- `frontend/src/components/BleepAssistant.jsx` — Navigation assistant and push alerts (`public/sw.js`)
- `frontend/src/ecosystem.js` — Shared event bus connecting My work, Garden, Focus, and Teach

## Production Build

Run `npm --prefix frontend run build` to verify the bundle.
Deploy to Vercel only when explicitly ready with `npx vercel --prod --yes`.
