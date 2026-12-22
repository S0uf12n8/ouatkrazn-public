# DEPLOY.md — Water Association Management System (Association Watkrazen)

Production packaging & deployment reference. The app is **100% offline**: once
copied to a PC it needs **no internet** to run.

---

## 1. What the end user does (daily use)

The client only ever touches **one** icon:

- **`Lancer l'application.vbs`** — double-click it. It starts the server
  silently (no black terminal window) and opens the app in the default browser
  at <http://localhost:5000>.

Optionally, run **`Créer un raccourci sur le bureau.bat`** once to place a
Desktop shortcut ("Association Watkrazen") with the association logo as its icon.
That shortcut points at the `.vbs`.

To stop the app: close the browser and, if desired, end the `pythonw.exe`
process (Task Manager). It uses no resources when idle.

**Login:** `admin` / `admin123` (full access) or `user` / `user123` (operator).

---

## 2. How it runs (architecture)

- **One process, one port.** Flask serves both the JSON API (`/api/...`) and the
  pre-built React app (`frontend/dist`) from `http://localhost:5000`. There is
  **no Vite dev server** in production.
- **Bundled Python.** A portable **Python 3.14.3 embeddable** lives in
  `python-embed/`. All backend packages are installed into its
  `Lib/site-packages`. The system Python is never used — `start.bat` even clears
  `PYTHONPATH`/`PYTHONHOME` so nothing leaks in.
- **Windowless launch.** `start.bat` starts the server with
  `python-embed\pythonw.exe` (the no-console Python). `Lancer l'application.vbs`
  runs `start.bat` with a hidden window, so the user sees zero terminals.
- **All paths are relative** (`%~dp0`), so the folder can be copied anywhere
  (USB stick, `C:\`, Desktop, another PC) and still works.
- **No CDN / internet at runtime.** Fonts (**Plus Jakarta Sans**) and **Font
  Awesome** icons are self-hosted: they are bundled into `frontend/dist/assets`
  at build time (via `@fontsource/plus-jakarta-sans` and
  `@fortawesome/fontawesome-free`, imported in `src/main.jsx`). The old CDN
  `<link>` tags were removed from `index.html`, so the UI renders correctly
  with zero network access.

### Bundled Python packages (`backend/requirements.txt`)
Flask 3.1.3, flask-cors 6.0.5, fpdf2 2.8.7 (+ Pillow, fonttools, defusedxml,
**uharfbuzz** for Arabic text shaping), Werkzeug, Jinja2, MarkupSafe, click,
itsdangerous, blinker, colorama. PDFs use **fpdf2** (not WeasyPrint).

---

## 3. Error handling

- **Backend:** every route is covered by a global Flask exception handler
  (`backend/app.py`). Unhandled errors **never** return a Python traceback —
  the client always gets a friendly bilingual JSON message
  (Arabic / French), and the real error + traceback is written to
  **`logs/error.log`** for later debugging.
- **Frontend:** a React **error boundary**
  (`frontend/src/components/ErrorBoundary.jsx`) catches any UI crash and shows a
  friendly Arabic/French screen with a "Recharger" button instead of a blank
  white page.

---

## 4. Automatic backups

Runs **on every app startup** (`backend/backup.py`, called from `app.py`):

- Copies the database to **`C:\ouatkrazn_backups\association_YYYY-MM-DD.db`**
  (one file per day; SQLite online-backup API, safe while in use).
- **Prunes backups older than 30 days** so the folder never grows without bound.
- A backup failure can never stop the app from starting (errors are logged,
  not raised).

> The backup folder is intentionally **outside** the app folder so moving or
> re-copying the app never erases the client's history.

---

## 5. Rebuilding from source (developer only, needs internet)

```powershell
# 1. Build the frontend
cd frontend
npm install
npm run build            # -> frontend/dist

# 2. (Re)create the embedded Python  (from the project root)
#    - download python-3.14.3-embed-amd64.zip -> extract to python-embed\
#    - edit python-embed\python314._pth: add "Lib\site-packages" and
#      uncomment "import site"
#    - bootstrap pip, then:
python-embed\python.exe -m pip install -r backend\requirements.txt
```

---

## 6. Files that ship vs. dev-only

**Ships (required to RUN):**
`python-embed/`, `backend/` (minus caches & one-off scripts), `frontend/dist/`,
`data/association.db`, `start.bat`, `Lancer l'application.vbs`,
`Créer un raccourci sur le bureau.bat`, `app.ico`, `DEPLOY.md`.
`logs/` is created automatically on first run.

**Dev-only (do NOT ship):** `frontend/node_modules/`, `frontend/src/`,
`frontend/public/`, Vite/oxlint configs, `excel_source/`, `migrate_excel.py`,
`EXCEL_ANALYSIS.md`, `bill_reference.jpg`,
`Water Association Management System.html`,
`backend/bulk_pay_jan_apr_2026.py`, unused `backend/logo.png` &
`backend/logo/`, `data/*.bak-*`, `__pycache__/`, `.claude/`, `CLAUDE.md`,
`.git/`.

---

## 7. Final shipped folder structure

```
Association Watkrazen/
├── Lancer l'application.vbs          <- the ONLY icon the user needs
├── Créer un raccourci sur le bureau.bat
├── start.bat
├── app.ico
├── DEPLOY.md
├── python-embed/                     <- portable Python 3.14.3 + all packages
│   ├── python.exe
│   ├── pythonw.exe                   <- windowless (used in production)
│   ├── python314._pth                <- enables Lib\site-packages
│   └── Lib/site-packages/...         <- Flask, fpdf2, Pillow, uharfbuzz, ...
├── backend/
│   ├── app.py                        <- static serving + global error handler
│   ├── backup.py
│   ├── database.py
│   ├── pdf_common.py  pdf_fonts.py
│   ├── requirements.txt
│   ├── fonts/                        <- Tahoma (Arabic + Latin)
│   ├── static/logo/logo.png          <- logo used in PDFs
│   └── routes/                       <- auth, dashboard, customers, readings,
│                                        bills, payments, reports, admin
├── frontend/
│   └── dist/                         <- built React app (index.html + assets)
└── data/
    └── association.db                <- the live SQLite database
```

At runtime the app also creates:
- `logs/error.log` (inside the app folder)
- `C:\ouatkrazn_backups\association_YYYY-MM-DD.db` (daily backups)
