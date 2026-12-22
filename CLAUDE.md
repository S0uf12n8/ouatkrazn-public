# CLAUDE.md — Water Association Management System

## What You Are Building
A local offline web application for a water association.
It replaces an Excel-based workflow.
It runs entirely on the user's Windows machine — no internet required.

## Stack
- **Frontend:** React + Vite
- **Backend:** Flask (Python)
- **Database:** SQLite (single local file)
- **PDF generation:** fpdf2 (WeasyPrint was replaced — it needs GTK, which doesn't run in the bundled offline Python)
- **Styling:** Tailwind CSS

## How to Run
- User runs a single `start.bat` file
- That file starts the Flask server and opens the app in the browser automatically
- No terminal knowledge required from the user

## Project Structure
```
project/
├── backend/
│   ├── app.py
│   ├── database.py
│   └── routes/
├── frontend/
│   ├── src/
│   │   ├── pages/
│   │   ├── components/
│   │   └── App.jsx
│   ├── index.html
│   └── vite.config.js
├── data/
│   └── association.db
├── start.bat
└── CLAUDE.md
```

## Users
Two users only — hardcoded for now:

| Role | Username | Password |
|---|---|---|
| Operator | user | user123 |
| Admin (Souf) | admin | admin123 |

**Operator** — enters data, generates bills, records payments. Cannot edit historical records or change settings.

**Admin** — everything the operator can do, plus edit any record, manage tariffs, manage users, access audit log.

## Development Order
Follow this exact order. Do not skip phases.

### Phase 1 — Project Setup
1. Initialize Flask backend with SQLite connection
2. Initialize React + Vite frontend
3. Connect frontend to backend via API
4. Create `start.bat` that launches Flask and opens browser
5. Confirm the app loads in browser before moving on

### Phase 2 — Authentication
1. Create login page (React)
2. Flask endpoint: `POST /api/login` — validates username and password, returns session token
3. Protect all routes — redirect to login if not authenticated
4. Admin and operator see the same login page
5. After login, redirect to dashboard

**Login page requirements:**
- Clean centered card design
- Username and password fields
- Show error message on wrong credentials
- No "forgot password" or "register" links

### Phase 3 — Dashboard
1. After login, user lands on the dashboard
2. Dashboard shows:
   - Total customers
   - Bills generated this month
   - Total collected this month
   - Total outstanding (unpaid)
3. Sidebar navigation with links to all sections
4. Top bar shows logged-in username and a logout button
5. Admin sees an "Admin" badge next to their name

### Phase 4 — Excel Analysis (Do this before building any data features)
1. Scan all Excel files in the `/excel_source` folder
2. For each file, identify: sheets, column headers, formulas, relationships
3. Translate every billing formula into plain English
4. Identify all data entities (customers, meters, readings, bills, payments, tariffs)
5. Write the findings to `EXCEL_ANALYSIS.md`
6. Do not build any data features until this file is written

### Phase 5 — Core Features (Build after Phase 4)
Build in this order based on what was found in the Excel analysis:
1. Customer management (list, add, edit, search)
2. Meter reading entry
3. Billing engine (consumption calculation + tariff application)
4. Bill PDF generation (A4, Arabic + French)
5. Payment recording
6. Reports

## UI Requirements
- Language: Arabic (RTL) and French — switchable
- Design: clean, modern, professional — not a default Bootstrap look
- All error messages in Arabic and French — no raw technical errors shown to the user
- Mobile-friendly is not required — desktop only
- No action should take more than 4 clicks from the dashboard

## Important Rules for Claude Code
- Do not ask for confirmation before editing files — just do it
- Do not invent billing logic — extract it from the Excel files first (Phase 4)
- Do not use placeholder data in the final app — use real column names from the Excel analysis
- Every API endpoint must handle errors and return a proper JSON error message
- Never expose raw Python errors or stack traces to the frontend
- SQLite database file goes in `/data/` — never in the frontend or backend folders
- All financial calculations happen in the backend — never in the frontend
- Commits should be small and focused — one feature at a time
## Git Rules
- Never run git add, git commit, or git push
- Never create branches
- Only write and edit code files
- The developer handles all version control manually