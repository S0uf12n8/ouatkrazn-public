import sqlite3
import os

DB_PATH = os.path.join(os.path.dirname(__file__), '..', 'data', 'association.db')


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA foreign_keys = ON')
    return conn


def init_db():
    conn = get_db()
    conn.executescript('''
        CREATE TABLE IF NOT EXISTS users (
            id       INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            role     TEXT NOT NULL CHECK(role IN ('admin','operator'))
        );
        INSERT OR IGNORE INTO users (username, password, role) VALUES ('user','user123','operator');
        INSERT OR IGNORE INTO users (username, password, role) VALUES ('admin','admin123','admin');

        CREATE TABLE IF NOT EXISTS tariffs (
            id               INTEGER PRIMARY KEY AUTOINCREMENT,
            price_per_m3     REAL NOT NULL DEFAULT 4.0,
            maintenance_fee  REAL NOT NULL DEFAULT 10.0,
            membership_fee   REAL NOT NULL DEFAULT 1.0,
            effective_from   TEXT NOT NULL DEFAULT '2025-01-01',
            created_at       TEXT DEFAULT (datetime('now'))
        );
        INSERT OR IGNORE INTO tariffs (id, price_per_m3, maintenance_fee, membership_fee, effective_from)
        VALUES (1, 4.0, 10.0, 1.0, '2025-01-01');

        CREATE TABLE IF NOT EXISTS customers (
            id           INTEGER PRIMARY KEY,
            meter_number TEXT UNIQUE NOT NULL,
            name         TEXT NOT NULL,
            address      TEXT,
            phone        TEXT,
            active       INTEGER NOT NULL DEFAULT 1,
            created_at   TEXT DEFAULT (datetime('now')),
            deleted_at   TEXT
        );

        CREATE TABLE IF NOT EXISTS readings (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_id   INTEGER NOT NULL REFERENCES customers(id),
            billing_round INTEGER NOT NULL,
            year          INTEGER NOT NULL,
            month         INTEGER NOT NULL,
            old_reading   REAL NOT NULL,
            new_reading   REAL NOT NULL,
            -- Meter-swap support: when the counter is physically replaced the new
            -- meter starts fresh, so new_reading may be < old_reading legitimately.
            -- Consumption for such a period = (old_final_reading - old_reading)
            --                               + (new_reading   - new_start_reading).
            is_meter_replacement INTEGER NOT NULL DEFAULT 0,
            old_final_reading    REAL,   -- old meter's final index at swap (nullable)
            new_start_reading    REAL,   -- new meter's starting index      (nullable)
            tariff_id     INTEGER NOT NULL DEFAULT 1 REFERENCES tariffs(id),
            issue_date    TEXT,
            due_date      TEXT,
            created_at    TEXT DEFAULT (datetime('now')),
            UNIQUE(customer_id, year, month)
        );

        CREATE TABLE IF NOT EXISTS bills (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            reading_id   INTEGER UNIQUE NOT NULL REFERENCES readings(id),
            customer_id  INTEGER NOT NULL REFERENCES customers(id),
            water_charge REAL NOT NULL,
            maintenance  REAL NOT NULL DEFAULT 10.0,
            installments REAL NOT NULL DEFAULT 0,
            late_fees    REAL NOT NULL DEFAULT 0,
            penalty_amount  REAL NOT NULL DEFAULT 0,
            penalty_applied INTEGER NOT NULL DEFAULT 0,
            amount_due   REAL NOT NULL,
            amount_paid  REAL NOT NULL DEFAULT 0,
            status       TEXT NOT NULL DEFAULT 'unpaid' CHECK(status IN ('unpaid','partial','paid')),
            created_at   TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS payments (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            bill_id     INTEGER NOT NULL REFERENCES bills(id),
            customer_id INTEGER NOT NULL REFERENCES customers(id),
            amount      REAL NOT NULL,
            paid_at     TEXT NOT NULL DEFAULT (datetime('now')),
            notes       TEXT
        );

        CREATE TABLE IF NOT EXISTS expenses (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            year       INTEGER NOT NULL,
            month      INTEGER NOT NULL,
            category   TEXT NOT NULL,
            amount     REAL NOT NULL,
            notes      TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS audit_log (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id    INTEGER REFERENCES users(id),
            action     TEXT NOT NULL,
            entity     TEXT,
            entity_id  INTEGER,
            detail     TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        );
    ''')

    # --- idempotent migrations for pre-existing databases ---
    cust_cols = [r[1] for r in conn.execute('PRAGMA table_info(customers)').fetchall()]
    if 'deleted_at' not in cust_cols:
        conn.execute('ALTER TABLE customers ADD COLUMN deleted_at TEXT')

    bill_cols = [r[1] for r in conn.execute('PRAGMA table_info(bills)').fetchall()]
    if 'penalty_amount' not in bill_cols:
        conn.execute('ALTER TABLE bills ADD COLUMN penalty_amount REAL NOT NULL DEFAULT 0')
    if 'penalty_applied' not in bill_cols:
        conn.execute('ALTER TABLE bills ADD COLUMN penalty_applied INTEGER NOT NULL DEFAULT 0')

    reading_cols = [r[1] for r in conn.execute('PRAGMA table_info(readings)').fetchall()]
    if 'is_meter_replacement' not in reading_cols:
        conn.execute('ALTER TABLE readings ADD COLUMN is_meter_replacement INTEGER NOT NULL DEFAULT 0')
    if 'old_final_reading' not in reading_cols:
        conn.execute('ALTER TABLE readings ADD COLUMN old_final_reading REAL')
    if 'new_start_reading' not in reading_cols:
        conn.execute('ALTER TABLE readings ADD COLUMN new_start_reading REAL')

    conn.execute('''
        CREATE TABLE IF NOT EXISTS penalty_config (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            amount     REAL NOT NULL DEFAULT 20,
            grace_days INTEGER NOT NULL DEFAULT 30,
            updated_at TEXT DEFAULT (datetime('now'))
        )
    ''')
    if not conn.execute('SELECT 1 FROM penalty_config LIMIT 1').fetchone():
        conn.execute('INSERT INTO penalty_config (amount, grace_days) VALUES (20, 30)')

    conn.commit()
    conn.close()
