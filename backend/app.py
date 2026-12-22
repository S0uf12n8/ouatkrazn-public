import os
import sys
import logging
import traceback

sys.path.insert(0, os.path.dirname(__file__))

from flask import Flask, jsonify, request, send_from_directory
from werkzeug.exceptions import HTTPException
from flask_cors import CORS

from database import init_db
from backup import run_backup
from routes.auth import auth_bp
from routes.dashboard import dashboard_bp
from routes.customers import customers_bp
from routes.readings import readings_bp
from routes.bills import bills_bp
from routes.payments import payments_bp
from routes.reports import reports_bp
from routes.admin import admin_bp

# --- paths (all relative to this file so the app is fully portable) ---
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(BASE_DIR)
DIST_DIR = os.path.join(PROJECT_ROOT, 'frontend', 'dist')
LOG_DIR = os.path.join(PROJECT_ROOT, 'logs')

# --- error logging: real errors go to logs/error.log, never to the user ---
os.makedirs(LOG_DIR, exist_ok=True)
logging.basicConfig(
    filename=os.path.join(LOG_DIR, 'error.log'),
    level=logging.WARNING,   # keep error.log focused on real problems
    format='%(asctime)s %(levelname)s [%(name)s] %(message)s',
    encoding='utf-8',
)
# Backup should still record its (rare) success/prune lines.
logging.getLogger('backup').setLevel(logging.INFO)

# Friendly bilingual messages (Arabic / French) — never a raw traceback.
ERR_UNEXPECTED = ('حدث خطأ غير متوقع. تم تسجيل المشكلة. يرجى إعادة المحاولة. / '
                  'Une erreur inattendue est survenue. Le problème a été '
                  'enregistré. Veuillez réessayer.')
ERR_NOT_FOUND = 'المورد غير موجود / Ressource introuvable'

# static_folder=None: we serve the built SPA ourselves via the catch-all below.
app = Flask(__name__, static_folder=None)


def _load_secret_key():
    """Session-signing key, generated once and kept in data/ (git-ignored),
    so it never lives in the source code or on GitHub."""
    import secrets
    path = os.path.join(PROJECT_ROOT, 'data', 'secret_key')
    try:
        with open(path, encoding='utf-8') as f:
            key = f.read().strip()
        if key:
            return key
    except FileNotFoundError:
        pass
    os.makedirs(os.path.dirname(path), exist_ok=True)
    key = secrets.token_hex(32)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(key)
    return key


app.secret_key = _load_secret_key()

# Kept for safety if the Vite dev server is ever used again; harmless in
# production because the SPA is served same-origin from this very server.
CORS(app, supports_credentials=True, origins=['http://localhost:5173'])

app.register_blueprint(auth_bp)
app.register_blueprint(dashboard_bp)
app.register_blueprint(customers_bp)
app.register_blueprint(readings_bp)
app.register_blueprint(bills_bp)
app.register_blueprint(payments_bp)
app.register_blueprint(reports_bp)
app.register_blueprint(admin_bp)


@app.route('/api/health', methods=['GET'])
def health():
    return {'status': 'ok'}


# --- global error handler: no raw Python traceback ever reaches the client ---
@app.errorhandler(Exception)
def handle_exception(e):
    is_api = request.path.startswith('/api')

    # Intentional HTTP errors (abort(404), 401, etc.)
    if isinstance(e, HTTPException):
        if is_api:
            msg = ERR_NOT_FOUND if e.code == 404 else (
                e.description if e.code and e.code < 500 else ERR_UNEXPECTED)
            return jsonify({'error': msg}), e.code
        # Non-API 404 (deep-link / refresh on a client route) -> serve the SPA.
        if e.code == 404:
            return send_from_directory(DIST_DIR, 'index.html')
        return jsonify({'error': ERR_UNEXPECTED}), e.code or 500

    # Truly unexpected error: log the real traceback, show a friendly message.
    app.logger.error('Unhandled exception on %s %s\n%s',
                     request.method, request.path, traceback.format_exc())
    return jsonify({'error': ERR_UNEXPECTED}), 500


# --- serve the built React SPA (frontend/dist) from this same server ---
@app.route('/', defaults={'path': ''})
@app.route('/<path:path>')
def serve_spa(path):
    # Never let the SPA fallback swallow an unknown /api path.
    if path.startswith('api/') or path == 'api':
        return jsonify({'error': ERR_NOT_FOUND}), 404

    candidate = os.path.join(DIST_DIR, path)
    if path and os.path.isfile(candidate):
        return send_from_directory(DIST_DIR, path)

    # Any client-side route (or the root) -> index.html; React Router handles it.
    return send_from_directory(DIST_DIR, 'index.html')


if __name__ == '__main__':
    init_db()
    run_backup()        # daily automatic backup on startup
    app.run(host='127.0.0.1', port=5000, debug=False)
