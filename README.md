# Ouatkrazn: water association management

Offline web app for a water association: members, meter readings, bills,
payments and reports, in French and Arabic. Flask + React + SQLite.

## Run it (Windows)

```
git clone https://github.com/S0uf12n8/ouatkrazn-public.git
```

Then double-click `start.bat`. It opens http://localhost:5000 in your browser.
Python and the built frontend are included, so there is nothing to install.

The database starts empty and is created in `data/` on first launch.
Default accounts: `admin` / `admin123` and `user` / `user123`. Change these
passwords in the admin page before using the app with real data.

The phone number and email printed on bills are placeholders. Set your own in
`backend/pdf_common.py`.

## Change the frontend

Needs Node.js:

```
cd frontend
npm install
npm run build
```

See `DEPLOY.md` for packaging details.

**Never commit real data.** `data/`, databases and Excel files are git-ignored.
