"""
Automatic daily backup of the SQLite database.

Runs once on every app startup (see app.py). Behaviour:
  * Copies data/association.db to C:\\ouatkrazn_backups\\association_YYYY-MM-DD.db
    using SQLite's online backup API (safe even if the DB is in use).
  * One file per calendar day — running the app several times a day does not
    create duplicates (an existing file for today is left untouched).
  * Backups older than RETENTION_DAYS are deleted so the folder never grows
    without bound.

A backup failure must NEVER prevent the application from starting, so every
error here is swallowed and logged rather than raised.
"""
import os
import glob
import sqlite3
import logging
import datetime

_BASE = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(_BASE, '..', 'data', 'association.db')

# Clearly named, absolute local folder (kept OUTSIDE the app folder so a
# reinstall / folder move never wipes the client's history).
BACKUP_DIR = r'C:\ouatkrazn_backups'
RETENTION_DAYS = 30

log = logging.getLogger('backup')


def run_backup():
    """Create today's backup (if missing) and prune old ones. Never raises."""
    try:
        if not os.path.exists(DB_PATH):
            log.warning('Backup skipped: database not found at %s', DB_PATH)
            return None

        os.makedirs(BACKUP_DIR, exist_ok=True)
        today = datetime.date.today().isoformat()          # e.g. 2026-07-10
        dest = os.path.join(BACKUP_DIR, f'association_{today}.db')

        if not os.path.exists(dest):
            _copy_db(DB_PATH, dest)
            log.info('Backup created: %s', dest)

        _prune_old_backups()
        return dest
    except Exception:
        log.exception('Automatic backup failed')
        return None


def _copy_db(src_path, dest_path):
    """Consistent copy using the SQLite online backup API."""
    src = sqlite3.connect(src_path)
    dst = sqlite3.connect(dest_path)
    try:
        with dst:
            src.backup(dst)
    finally:
        dst.close()
        src.close()


def _prune_old_backups():
    """Delete association_*.db backups older than RETENTION_DAYS."""
    cutoff = datetime.date.today() - datetime.timedelta(days=RETENTION_DAYS)
    for path in glob.glob(os.path.join(BACKUP_DIR, 'association_*.db')):
        name = os.path.basename(path)
        date_str = name[len('association_'):-len('.db')]
        try:
            file_date = datetime.date.fromisoformat(date_str)
        except ValueError:
            continue  # unexpected name, leave it alone
        if file_date < cutoff:
            try:
                os.remove(path)
                log.info('Pruned old backup: %s', name)
            except OSError:
                log.warning('Could not delete old backup: %s', name)
