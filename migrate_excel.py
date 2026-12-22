"""
migrate_excel.py — One-time Excel → SQLite migration
Reads all Excel files in /excel_source and imports:
  1. Customers  (BaseAdhérents.xls → BaseAdérents sheet)
  2. Readings   (PaieMonsuels.xls  → one sheet per month)
  3. Bills      (derived from each reading — status 'unpaid' by default)
  4. Payments   (not available at per-customer granularity — skipped)

Safe to run twice: duplicates are detected and silently skipped.

Usage:
  py migrate_excel.py                  — full migration
  py migrate_excel.py --skip-customers — skip customers (already imported)
  py migrate_excel.py --fix-customers  — fix/insert missing customers then re-import readings

Requirements: xlrd (already installed alongside Flask backend)
  py -m pip install xlrd==2.0.2
"""

import os
import sys
import sqlite3
import traceback
from datetime import datetime, timedelta

try:
    import xlrd
    from xlrd import xldate_as_datetime
except ImportError:
    sys.exit("Missing: py -m pip install xlrd==2.0.2")

# ── Paths ──────────────────────────────────────────────────────────────────────
ROOT      = os.path.dirname(os.path.abspath(__file__))
DB_PATH   = os.path.join(ROOT, 'data', 'association.db')
XL_DIR    = os.path.join(ROOT, 'excel_source', 'مختلف الأداءات')
BASE_ADH  = os.path.join(XL_DIR, 'BaseAdhérents.xls')
PAIE      = os.path.join(XL_DIR, 'PaieMonsuels.xls')

# French month name → month number (actual sheet names in PaieMonsuels.xls)
MONTH_FR = {
    'Janvier':   1,
    'Février':   2,
    'Mars':      3,
    'Avril':     4,
    'Mai':       5,
    'Juin':      6,
    'Juillet':   7,
    'Août':      8,
    'Septembre': 9,
    'Octobre':  10,
    'Novembre': 11,
    'Décembre': 12,
}

# xlrd cell type constants
XL_EMPTY  = 0
XL_TEXT   = 1
XL_NUMBER = 2
XL_DATE   = 3
XL_BOOL   = 4

# ── Counters ───────────────────────────────────────────────────────────────────
stats = {
    'customers_imported': 0,
    'customers_skipped':  0,
    'readings_imported':  0,
    'readings_skipped':   0,
    'bills_imported':     0,
    'bills_skipped':      0,
    'errors':             [],
}


def log_error(ctx, exc):
    msg = f"[{ctx}] {type(exc).__name__}: {exc}"
    stats['errors'].append(msg)
    print(f"  WARNING  {msg}")


# ── xlrd cell helpers ──────────────────────────────────────────────────────────
def cell_val(sh, row, col):
    if col >= sh.ncols or row >= sh.nrows:
        return None
    return sh.cell_value(row, col)


def cell_type(sh, row, col):
    if col >= sh.ncols or row >= sh.nrows:
        return XL_EMPTY
    return sh.cell_type(row, col)


def to_int(sh, row, col):
    """Return cell value as a positive int, or None."""
    if col >= sh.ncols or row >= sh.nrows:
        return None
    ct = sh.cell_type(row, col)
    cv = sh.cell_value(row, col)
    if ct == XL_NUMBER:
        try:
            i = int(float(cv))
            return i if i > 0 else None
        except (ValueError, TypeError):
            return None
    if ct == XL_TEXT:
        try:
            i = int(float(str(cv).strip()))
            return i if i > 0 else None
        except (ValueError, TypeError):
            return None
    return None


def to_float(sh, row, col, fallback=0.0):
    """Return cell value as float, or fallback."""
    if col >= sh.ncols or row >= sh.nrows:
        return fallback
    ct = sh.cell_type(row, col)
    cv = sh.cell_value(row, col)
    if ct == XL_NUMBER:
        try:
            return float(cv)
        except Exception:
            return fallback
    if ct == XL_TEXT:
        try:
            return float(str(cv).strip())
        except Exception:
            return fallback
    return fallback


def to_str(sh, row, col):
    """Return cell as stripped string, or empty string."""
    if col >= sh.ncols or row >= sh.nrows:
        return ''
    ct = sh.cell_type(row, col)
    cv = sh.cell_value(row, col)
    if ct in (XL_EMPTY, XL_BOOL):
        return ''
    if ct == XL_NUMBER:
        try:
            i = int(float(cv))
            return str(i) if float(cv) == i else str(cv)
        except Exception:
            return str(cv)
    return str(cv).strip()


def to_date(sh, row, col, datemode=0):
    """Return ISO date string from an xlrd cell (XL_DATE or text), or None."""
    if col >= sh.ncols or row >= sh.nrows:
        return None
    ct = sh.cell_type(row, col)
    cv = sh.cell_value(row, col)
    if ct == XL_DATE:
        try:
            return xldate_as_datetime(cv, datemode).strftime('%Y-%m-%d')
        except Exception:
            return None
    if ct == XL_TEXT:
        s = str(cv).strip()
        for fmt in ('%Y-%m-%d', '%d/%m/%Y', '%d-%m-%Y', '%m/%d/%Y'):
            try:
                return datetime.strptime(s, fmt).strftime('%Y-%m-%d')
            except ValueError:
                pass
    return None


# ── DB ─────────────────────────────────────────────────────────────────────────
def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA foreign_keys = ON')
    return conn


# ── Phase 1: Customers ─────────────────────────────────────────────────────────
def import_customers(conn):
    print('\n── Phase 1: Customers (BaseAdhérents.xls) ──────────────────────────')
    if not os.path.exists(BASE_ADH):
        print(f'  File not found: {BASE_ADH}')
        stats['errors'].append('BaseAdhérents.xls missing')
        return None

    try:
        wb = xlrd.open_workbook(BASE_ADH)
    except Exception as e:
        log_error('customers/open', e)
        return None

    sh = None
    for name in wb.sheet_names():
        if 'Adh' in name or 'Adér' in name or name.lower().startswith('base'):
            sh = wb.sheet_by_name(name)
            print(f"  Using sheet: '{name}'")
            break
    if sh is None:
        sh = wb.sheet_by_index(0)
        print(f"  Using first sheet: '{sh.name}'")

    cur = conn.cursor()
    year_detected = None

    for r in range(sh.nrows):
        # C3 (row 2, col 2) contains the year
        if r == 2 and year_detected is None:
            v = cell_val(sh, r, 2)
            try:
                y = int(float(v))
                if 2000 < y < 2100:
                    year_detected = y
            except (TypeError, ValueError):
                pass

        # Col A: customer ID (must be a positive int)
        cust_id = to_int(sh, r, 0)
        if cust_id is None:
            continue

        # Col C: name (must be non-empty text)
        name = to_str(sh, r, 2)
        if not name:
            continue

        # Col B: meter number (fall back to customer ID string)
        meter_v   = to_int(sh, r, 1)
        meter_num = str(meter_v) if meter_v else str(cust_id)

        # Col D (index 3): قن January — 1 = active, 0/blank = inactive
        qn = to_float(sh, r, 3, fallback=0.0)
        active = 1 if qn > 0 else 0

        try:
            cur.execute('''
                INSERT INTO customers (id, meter_number, name, active)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(id) DO NOTHING
            ''', (cust_id, meter_num, name, active))

            if cur.rowcount == 1:
                stats['customers_imported'] += 1
            else:
                stats['customers_skipped'] += 1

        except Exception as e:
            log_error(f'customers/insert #{cust_id}', e)

    conn.commit()
    print(f"  Imported: {stats['customers_imported']}  |  "
          f"Already existed: {stats['customers_skipped']}")
    if year_detected:
        print(f"  Detected year from BaseAdérents: {year_detected}")
    return year_detected


# ── Phase 2 & 3: Readings + Bills ─────────────────────────────────────────────
#
# PaieMonsuels.xls — monthly sheet layout (verified against actual file):
#
# Row 0:  [month_num, '', '', 'الصيانة', 'Dh', 10.0, '', '', 'ثمن المتر المكعب:', '', 4.0]
# Row 1:  ['', '', '', 'الجولة', round_number, '', '', '', '', '', 'Dh']
# Row 2:  ['', '', '', 'تاريخ الإشعار:', '', issue_date(XL_DATE), '', '', 'يودى قبل', due_date(XL_DATE), '']
# Row 3:  ['', '', '', month_name_arabic, ...]
# Row 4:  ['رقم الانخراط', 'الاسم و النسب', 'CODE', 'القديم', 'الجديد', 'الفرق', 'الثمن', 'الصيانة', 'الأقساط', 'الدعائر', 'المجموع']
# Row 5:  ['السنة', year, 1, 'O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7', 'O8']
# Row 6+: data — one row per customer
#
# Column mapping (0-based):
#   0: customer ID (رقم الانخراط)
#   1: name — denormalized, ignored
#   2: CODE — ignored
#   3: old reading (القديم)
#   4: new reading (الجديد)
#   5: consumption (الفرق) — computed, not stored separately
#   6: water charge (الثمن) — computed, not stored separately
#   7: maintenance (الصيانة) — always 10, taken from tariff
#   8: installments (الأقساط)
#   9: late fees (الدعائر)
#  10: total (المجموع) — computed, not stored separately

def import_readings(conn, default_year=None):
    print('\n── Phase 2–3: Readings + Bills (PaieMonsuels.xls) ─────────────────')
    if not os.path.exists(PAIE):
        print(f'  File not found: {PAIE}')
        stats['errors'].append('PaieMonsuels.xls missing')
        return

    try:
        wb = xlrd.open_workbook(PAIE)
    except Exception as e:
        log_error('readings/open', e)
        return

    cur = conn.cursor()

    # Active tariff from DB
    cur.execute('SELECT * FROM tariffs ORDER BY effective_from DESC LIMIT 1')
    tariff_row      = cur.fetchone()
    tariff_id       = tariff_row['id']             if tariff_row else 1
    price_per_m3    = tariff_row['price_per_m3']   if tariff_row else 4.0
    maintenance_fee = tariff_row['maintenance_fee'] if tariff_row else 10.0

    sheets_processed = 0

    for sheet_name in wb.sheet_names():
        month_num = MONTH_FR.get(sheet_name.strip())
        if month_num is None:
            continue  # skip البوابة or any non-month sheet

        sh = wb.sheet_by_name(sheet_name)
        print(f"\n  Sheet: '{sheet_name}' (month {month_num:>2}) — {sh.nrows} rows")
        sheets_processed += 1

        # ── Extract header metadata ────────────────────────────────────────
        billing_round = None
        issue_date    = None
        due_date      = None
        year          = default_year

        # Row 1: billing round is at col 4 (first XL_NUMBER cell after 'الجولة')
        if sh.nrows > 1:
            for c in range(sh.ncols):
                v = to_int(sh, 1, c)
                if v and 1 <= v <= 9999:
                    billing_round = v
                    break

        # Row 2: issue_date at col 5 (XL_DATE), due_date at col 9 (XL_DATE)
        if sh.nrows > 2:
            dates_found = []
            for c in range(sh.ncols):
                ds = to_date(sh, 2, c, wb.datemode)
                if ds:
                    dates_found.append(ds)
                if len(dates_found) == 2:
                    break
            if dates_found:
                issue_date = dates_found[0]
            if len(dates_found) >= 2:
                due_date = dates_found[1]

        # Row 5: year is at col 1 (XL_NUMBER, 4-digit value 2000–2100)
        if year is None and sh.nrows > 5:
            for c in range(sh.ncols):
                v = to_int(sh, 5, c)
                if v and 2000 < v < 2100:
                    year = v
                    break

        if year is None:
            year = datetime.now().year
        if billing_round is None:
            billing_round = 0
        if due_date is None and issue_date:
            try:
                d = datetime.strptime(issue_date, '%Y-%m-%d') + timedelta(days=10)
                due_date = d.strftime('%Y-%m-%d')
            except Exception:
                pass

        print(f"    Year={year}  Round={billing_round}  Issue={issue_date}  Due={due_date}")

        month_read_imported = 0
        month_read_skipped  = 0
        month_bill_imported = 0
        month_bill_skipped  = 0

        # Data starts at row 6 (0-based)
        for r in range(6, sh.nrows):
            # Col 0: customer ID — must be a positive integer
            cust_id = to_int(sh, r, 0)
            if cust_id is None:
                continue

            # Cols 3 & 4: old and new meter readings — must be numeric
            ct_old = cell_type(sh, r, 3)
            ct_new = cell_type(sh, r, 4)
            if ct_old != XL_NUMBER or ct_new != XL_NUMBER:
                continue

            old_r = cell_val(sh, r, 3)
            new_r = cell_val(sh, r, 4)

            # Skip rows where readings are entirely zero (unfilled)
            if old_r == 0 and new_r == 0:
                continue

            # Col 8: installments (الأقساط), Col 9: late fees (الدعائر)
            installments = to_float(sh, r, 8)
            late_fees    = to_float(sh, r, 9)

            consumption  = max(0.0, new_r - old_r)
            water_charge = round(consumption * price_per_m3, 2)
            amount_due   = round(
                water_charge + maintenance_fee + installments + late_fees, 2)

            try:
                cur.execute('''
                    INSERT INTO readings
                        (customer_id, billing_round, year, month,
                         old_reading, new_reading, tariff_id, issue_date, due_date)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(customer_id, year, month) DO NOTHING
                ''', (cust_id, billing_round, year, month_num,
                      old_r, new_r, tariff_id, issue_date, due_date))

                if cur.rowcount == 1:
                    reading_id = cur.lastrowid
                    cur.execute('''
                        INSERT INTO bills
                            (reading_id, customer_id, water_charge, maintenance,
                             installments, late_fees, amount_due, amount_paid, status)
                        VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'unpaid')
                        ON CONFLICT(reading_id) DO NOTHING
                    ''', (reading_id, cust_id, water_charge, maintenance_fee,
                          installments, late_fees, amount_due))

                    stats['readings_imported'] += 1
                    month_read_imported += 1
                    if cur.rowcount == 1:
                        stats['bills_imported'] += 1
                        month_bill_imported += 1
                    else:
                        stats['bills_skipped'] += 1
                        month_bill_skipped += 1

                else:
                    stats['readings_skipped'] += 1
                    month_read_skipped += 1

            except sqlite3.IntegrityError as e:
                if 'FOREIGN KEY' in str(e):
                    log_error(f'{sheet_name} row {r+1} FK cust_id={cust_id}', e)
                else:
                    log_error(f'{sheet_name} row {r+1}', e)
            except Exception as e:
                log_error(f'{sheet_name} row {r+1}', e)

        conn.commit()
        print(f"    Readings → inserted {month_read_imported}  skipped {month_read_skipped}")
        print(f"    Bills    → inserted {month_bill_imported}  skipped {month_bill_skipped}")

    if sheets_processed == 0:
        print('  No month sheets found. Expected French names: Janvier…Décembre.')

    print(f"\n  Readings total — Imported: {stats['readings_imported']}  "
          f"Skipped (already existed): {stats['readings_skipped']}")
    print(f"  Bills total    — Imported: {stats['bills_imported']}  "
          f"Skipped (already existed): {stats['bills_skipped']}")


# ── Phase 1b: Fix missing customers ───────────────────────────────────────────
def fix_missing_customers(conn):
    """
    Detect customers present in Excel but absent from DB.
    For each missing customer, resolve any meter_number UNIQUE conflict
    (e.g. a test record occupying the wrong meter), then insert the real customer.
    Returns the year detected from BaseAdhérents (same as import_customers).
    """
    print('\n── Phase 1b: Fix missing customers (BaseAdhérents.xls) ────────────')
    if not os.path.exists(BASE_ADH):
        print(f'  File not found: {BASE_ADH}')
        stats['errors'].append('BaseAdhérents.xls missing')
        return None

    try:
        wb = xlrd.open_workbook(BASE_ADH)
    except Exception as e:
        log_error('fix_customers/open', e)
        return None

    sh = None
    for name in wb.sheet_names():
        if 'Adh' in name or 'Adér' in name or name.lower().startswith('base'):
            sh = wb.sheet_by_name(name)
            break
    if sh is None:
        sh = wb.sheet_by_index(0)

    # Build full Excel customer map: {id: (name, meter_num, active)}
    xl_customers = {}
    year_detected = None
    for r in range(sh.nrows):
        if r == 2 and year_detected is None:
            v = cell_val(sh, r, 2)
            try:
                y = int(float(v))
                if 2000 < y < 2100:
                    year_detected = y
            except (TypeError, ValueError):
                pass

        cust_id = to_int(sh, r, 0)
        if cust_id is None:
            continue
        name = to_str(sh, r, 2)
        if not name:
            continue
        meter_v   = to_int(sh, r, 1)
        meter_num = str(meter_v) if meter_v else str(cust_id)
        qn        = to_float(sh, r, 3, fallback=0.0)
        active    = 1 if qn > 0 else 0
        xl_customers[cust_id] = (name, meter_num, active)

    cur = conn.cursor()

    # IDs already in DB
    db_ids = {row[0] for row in cur.execute('SELECT id FROM customers').fetchall()}

    missing_ids = sorted(set(xl_customers.keys()) - db_ids)
    if not missing_ids:
        print(f'  No missing customers. DB has {len(db_ids)}, Excel has {len(xl_customers)}.')
        return year_detected

    print(f'  Excel: {len(xl_customers)}  DB: {len(db_ids)}  Missing: {missing_ids}')

    fixes   = []   # (id, old_name, new_name, old_meter, new_meter)
    inserts = []   # (id, name, meter_num)

    for cust_id in missing_ids:
        xl_name, xl_meter, xl_active = xl_customers[cust_id]

        # Check if the target meter_number is already taken
        blocker = cur.execute(
            'SELECT id, name, meter_number FROM customers WHERE meter_number=?',
            (xl_meter,)
        ).fetchone()

        if blocker:
            blocker_id, blocker_name, blocker_meter = blocker
            # The blocking record's own correct meter should be str(blocker_id)
            correct_meter_for_blocker = str(blocker_id)
            # Only auto-fix if the blocking record looks like test/placeholder data
            # (name is 'test') or its meter doesn't match its own ID
            if blocker_name.lower() == 'test' or blocker_meter != correct_meter_for_blocker:
                # Fix the blocker: give it the correct meter from Excel (or fallback to its own ID)
                if blocker_id in xl_customers:
                    correct_name, correct_meter, _ = xl_customers[blocker_id]
                else:
                    correct_name  = blocker_name
                    correct_meter = correct_meter_for_blocker
                cur.execute(
                    'UPDATE customers SET name=?, meter_number=? WHERE id=?',
                    (correct_name, correct_meter, blocker_id)
                )
                fixes.append((blocker_id, blocker_name, correct_name, blocker_meter, correct_meter))
                print(f'  Fixed  id={blocker_id}: name {blocker_name!r}→{correct_name!r}  '
                      f'meter {blocker_meter!r}→{correct_meter!r}')
            else:
                print(f'  SKIP   id={cust_id}: meter {xl_meter!r} blocked by id={blocker_id} '
                      f'({blocker_name!r}) — cannot auto-resolve')
                stats['errors'].append(
                    f'customer {cust_id} meter {xl_meter} blocked by existing id={blocker_id}')
                continue

        # Now insert the missing customer
        try:
            cur.execute('''
                INSERT INTO customers (id, meter_number, name, active)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(id) DO NOTHING
            ''', (cust_id, xl_meter, xl_name, xl_active))
            if cur.rowcount == 1:
                inserts.append((cust_id, xl_name, xl_meter))
                stats['customers_imported'] += 1
                print(f'  Inserted id={cust_id}: {xl_name!r}  meter={xl_meter!r}')
            else:
                stats['customers_skipped'] += 1
        except Exception as e:
            log_error(f'fix_customers/insert #{cust_id}', e)

    conn.commit()

    # Final count
    db_after = cur.execute('SELECT COUNT(*) FROM customers').fetchone()[0]
    status   = 'OK' if db_after == len(xl_customers) else 'MISMATCH'
    print(f'\n  FINAL COUNT — Excel: {len(xl_customers)}  DB: {db_after}  [{status}]')
    for blocker_id, old_name, new_name, old_meter, new_meter in fixes:
        print(f'    Customer {blocker_id}: fixed {old_name!r}->{new_name!r} (meter: {old_meter!r}->{new_meter!r})')
    for cust_id, name, meter in inserts:
        print(f'    Customer {cust_id}: inserted {name!r}')

    return year_detected


# ── Phase 4: Payments ──────────────────────────────────────────────────────────
def import_payments():
    print('\n── Phase 4: Payments ───────────────────────────────────────────────')
    print('  PaieMonsuels.xls records amounts due, not individual payment receipts.')
    print('  Les Cahiers.xlsx has per-round income totals only (no customer link).')
    print('  Per-customer payment history cannot be reconstructed from these files.')
    print('  All imported bills are marked "unpaid". Use the app to record payments.')


# ── Audit report: Excel vs DB ─────────────────────────────────────────────────
def print_audit_report(conn):
    print('\n' + '=' * 65)
    print('  AUDIT REPORT — Excel source vs database')
    print('=' * 65)

    # ── Customers ──────────────────────────────────────────────────────────
    excel_customers = 0
    if os.path.exists(BASE_ADH):
        try:
            wb = xlrd.open_workbook(BASE_ADH)
            sh = None
            for name in wb.sheet_names():
                if 'Adh' in name or 'Adér' in name or name.lower().startswith('base'):
                    sh = wb.sheet_by_name(name)
                    break
            if sh is None:
                sh = wb.sheet_by_index(0)
            for r in range(sh.nrows):
                cust_id = to_int(sh, r, 0)
                name    = to_str(sh, r, 2)
                if cust_id and name:
                    excel_customers += 1
        except Exception:
            excel_customers = -1

    db_customers = conn.execute('SELECT COUNT(*) FROM customers').fetchone()[0]
    status_c = 'OK' if excel_customers == db_customers else 'MISMATCH'
    print(f"  {'customers':<12} Excel: {excel_customers:>5}   DB: {db_customers:>5}   [{status_c}]")

    # ── Readings per month ─────────────────────────────────────────────────
    excel_by_month = {}
    db_by_month    = {}
    total_excel_r  = 0
    total_db_r     = 0

    if os.path.exists(PAIE):
        try:
            wb2 = xlrd.open_workbook(PAIE)
            for sheet_name in wb2.sheet_names():
                m = MONTH_FR.get(sheet_name.strip())
                if m is None:
                    continue
                sh2 = wb2.sheet_by_name(sheet_name)
                cnt = 0
                for r in range(6, sh2.nrows):
                    if cell_type(sh2, r, 0) != XL_NUMBER:
                        continue
                    cid = to_int(sh2, r, 0)
                    if not cid:
                        continue
                    ct_old = cell_type(sh2, r, 3)
                    ct_new = cell_type(sh2, r, 4)
                    if ct_old != XL_NUMBER or ct_new != XL_NUMBER:
                        continue
                    old_r = sh2.cell_value(r, 3)
                    new_r = sh2.cell_value(r, 4)
                    if old_r == 0 and new_r == 0:
                        continue
                    cnt += 1
                excel_by_month[m] = cnt
                total_excel_r += cnt
        except Exception as e:
            print(f"  WARNING: could not re-scan PaieMonsuels.xls for audit: {e}")

    rows = conn.execute(
        'SELECT month, COUNT(*) FROM readings GROUP BY month ORDER BY month'
    ).fetchall()
    for row in rows:
        db_by_month[row[0]] = row[1]
        total_db_r += row[1]

    MONTH_NAMES = {
        1:'Janvier', 2:'Février', 3:'Mars', 4:'Avril', 5:'Mai', 6:'Juin',
        7:'Juillet', 8:'Août', 9:'Septembre', 10:'Octobre', 11:'Novembre', 12:'Décembre'
    }
    print(f"\n  {'Month':<14} {'Excel':>7}   {'DB':>7}   Status")
    print(f"  {'-'*14} {'-'*7}   {'-'*7}   {'-'*8}")
    all_months = sorted(set(list(excel_by_month.keys()) + list(db_by_month.keys())))
    for m in all_months:
        ex = excel_by_month.get(m, 0)
        db = db_by_month.get(m, 0)
        st = 'OK' if ex == db else 'MISMATCH'
        print(f"  {MONTH_NAMES.get(m, str(m)):<14} {ex:>7}   {db:>7}   [{st}]")
    print(f"  {'TOTAL readings':<14} {total_excel_r:>7}   {total_db_r:>7}   "
          f"[{'OK' if total_excel_r == total_db_r else 'MISMATCH'}]")

    # ── Bills ──────────────────────────────────────────────────────────────
    db_bills = conn.execute('SELECT COUNT(*) FROM bills').fetchone()[0]
    status_b = 'OK' if total_db_r == db_bills else 'MISMATCH'
    print(f"\n  {'bills':<14} Expected: {total_db_r:>5} (=readings)   DB: {db_bills:>5}   [{status_b}]")

    # ── Payments ───────────────────────────────────────────────────────────
    db_payments = conn.execute('SELECT COUNT(*) FROM payments').fetchone()[0]
    print(f"\n  {'payments':<14} Excel: N/A (no per-customer data)   DB: {db_payments:>5}   [N/A]")

    print('=' * 65)


# ── Main ───────────────────────────────────────────────────────────────────────
def main():
    skip_customers = '--skip-customers' in sys.argv
    fix_customers  = '--fix-customers'  in sys.argv

    print('=' * 65)
    print('  Water Association -- Excel to SQLite Migration')
    print(f'  DB    : {DB_PATH}')
    print(f'  Source: {XL_DIR}')
    if skip_customers:
        print('  Mode  : readings + bills only (--skip-customers)')
    elif fix_customers:
        print('  Mode  : fix missing customers + re-import readings (--fix-customers)')
    print('=' * 65)

    if not os.path.exists(DB_PATH):
        sys.exit(
            f'\nDatabase not found: {DB_PATH}\n'
            'Run the Flask app at least once first to create it (start.bat).'
        )

    if not os.path.isdir(XL_DIR):
        sys.exit(f'\nExcel source folder not found: {XL_DIR}')

    conn = get_db()
    try:
        if skip_customers:
            print('\n── Phase 1: Customers — SKIPPED (--skip-customers) ────────────────')
            detected_year = None
        elif fix_customers:
            detected_year = fix_missing_customers(conn)
        else:
            detected_year = import_customers(conn)

        import_readings(conn, default_year=detected_year)
        import_payments()
        print_audit_report(conn)

    except KeyboardInterrupt:
        print('\n\nInterrupted.')
    except Exception:
        traceback.print_exc()
    finally:
        conn.close()

    # ── Final summary ──────────────────────────────────────────────────────
    print('\n' + '=' * 65)
    print('  SUMMARY')
    print('=' * 65)
    if not skip_customers:
        print(f"  Customers : {stats['customers_imported']:>5} fixed/imported  "
              f"| {stats['customers_skipped']:>5} already existed")
    print(f"  Readings  : {stats['readings_imported']:>5} imported  "
          f"| {stats['readings_skipped']:>5} already existed")
    print(f"  Bills     : {stats['bills_imported']:>5} created   "
          f"| {stats['bills_skipped']:>5} already existed")
    print(f"  Payments  : {'N/A':>5} — see note above")

    if stats['errors']:
        print(f"\n  Errors ({len(stats['errors'])}):")
        for e in stats['errors']:
            print(f'    * {e}')
    else:
        print('\n  No errors.')

    print('=' * 65)


if __name__ == '__main__':
    main()
