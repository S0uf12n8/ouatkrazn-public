from flask import Blueprint, request, jsonify, session
from database import get_db
from datetime import date, timedelta

readings_bp = Blueprint('readings', __name__)

def login_required(f):
    from functools import wraps
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user_id' not in session:
            return jsonify({'error': 'غير مصرح / Non autorisé'}), 401
        return f(*args, **kwargs)
    return decorated


def _compute_bill(consumption, tariff, late_fees=0):
    # Bill total = water + maintenance + penalty (الدعائر / late_fees).
    # Acomptes (installments) were removed from the billing model — the column
    # is kept for historical data but no longer added to new bills.
    water_charge = round(consumption * tariff['price_per_m3'], 2)
    maintenance = tariff['maintenance_fee']
    amount_due = round(water_charge + maintenance + late_fees, 2)
    return water_charge, maintenance, amount_due


def bill_status(paid, due):
    """paid / partial / unpaid from the amounts (shared by readings + payments)."""
    if paid >= due - 0.01:
        return 'paid'
    return 'partial' if paid > 0 else 'unpaid'


def _locked_for_operator(db, reading_id):
    """Historical records: once a bill has any payment, only the admin may
    change the reading behind it (CLAUDE.md — operator cannot edit history)."""
    if session.get('role') == 'admin':
        return False
    row = db.execute('SELECT amount_paid FROM bills WHERE reading_id=?', (reading_id,)).fetchone()
    return bool(row and (row['amount_paid'] or 0) > 0)


def _refresh_status_and_audit(db, reading_id, detail):
    b = db.execute('SELECT id, amount_due, amount_paid FROM bills WHERE reading_id=?',
                   (reading_id,)).fetchone()
    if not b:
        return
    db.execute('UPDATE bills SET status=? WHERE id=?',
               (bill_status(b['amount_paid'] or 0, b['amount_due']), b['id']))
    db.execute('INSERT INTO audit_log (user_id, action, entity, entity_id, detail) VALUES (?,?,?,?,?)',
               (session.get('user_id'), 'edit_reading', 'bill', b['id'], detail))


def _opt_float(v):
    """Parse an optional numeric field: '' / None -> None, else float."""
    if v is None or v == '':
        return None
    return float(v)


def _reading_consumption(old_r, new_r, is_repl, old_final, new_start):
    """
    Validate a single reading and return (consumption, error).

    `error` is a bilingual string when the reading is invalid (and consumption is
    None); otherwise error is None and consumption is the m³ to bill.

    - Normal reading: new_reading must be >= old_reading. Never auto-corrected.
    - Meter replacement (is_repl): the new counter starts fresh, so new_reading may
      be < old_reading. Consumption = usage on the OLD meter before the swap
      (old_final - old_reading) + usage on the NEW meter after it (new_reading -
      new_start). Both segments must be non-negative, so it requires and validates
      old_final and new_start (never assumes 0).
    """
    if not is_repl:
        if new_r < old_r:
            return None, ("القراءة الجديدة لا يمكن أن تكون أقل من القديمة / "
                          "Le nouveau relevé ne peut pas être inférieur à l'ancien")
        return round(new_r - old_r, 3), None

    if old_final is None or new_start is None:
        return None, ("عداد مُستبدل: القراءة النهائية للعداد القديم ومؤشر انطلاق العداد الجديد مطلوبان / "
                      "Compteur remplacé : l'index final de l'ancien compteur et l'index de départ du nouveau sont requis")
    if old_final < old_r:
        return None, ("القراءة النهائية للعداد القديم يجب أن تكون ≥ القراءة القديمة / "
                      "L'index final de l'ancien compteur doit être ≥ l'ancien relevé")
    if new_r < new_start:
        return None, ("القراءة الجديدة يجب أن تكون ≥ مؤشر انطلاق العداد الجديد / "
                      "Le nouveau relevé doit être ≥ l'index de départ du nouveau compteur")
    return round((old_final - old_r) + (new_r - new_start), 3), None


@readings_bp.route('/api/readings', methods=['GET'])
@login_required
def list_readings():
    year = request.args.get('year', type=int)
    month = request.args.get('month', type=int)
    customer_id = request.args.get('customer_id', type=int)
    db = get_db()
    try:
        sql = '''
            SELECT r.*, c.name as customer_name, c.meter_number,
                   b.id as bill_id, b.amount_due, b.amount_paid, b.status as bill_status
            FROM readings r
            JOIN customers c ON c.id = r.customer_id
            LEFT JOIN bills b ON b.reading_id = r.id
            WHERE c.deleted_at IS NULL
        '''
        params = []
        if year:
            sql += ' AND r.year=?'; params.append(year)
        if month:
            sql += ' AND r.month=?'; params.append(month)
        if customer_id:
            sql += ' AND r.customer_id=?'; params.append(customer_id)
        sql += ' ORDER BY r.year DESC, r.month DESC, c.id'
        rows = db.execute(sql, params).fetchall()
        return jsonify([dict(r) for r in rows])
    finally:
        db.close()


@readings_bp.route('/api/readings/month', methods=['GET'])
@login_required
def get_month_readings():
    """Return all customers with their reading for the given month (or blank if not entered)."""
    year = request.args.get('year', type=int, default=date.today().year)
    month = request.args.get('month', type=int, default=date.today().month)
    db = get_db()
    try:
        customers = db.execute(
            'SELECT * FROM customers WHERE active=1 AND deleted_at IS NULL ORDER BY id'
        ).fetchall()
        reading_map = {}
        rows = db.execute(
            'SELECT r.*, b.id as bill_id, b.status as bill_status, b.amount_due, b.amount_paid '
            'FROM readings r LEFT JOIN bills b ON b.reading_id=r.id '
            'WHERE r.year=? AND r.month=?', (year, month)
        ).fetchall()
        for r in rows:
            reading_map[r['customer_id']] = dict(r)

        # For each customer, the new_reading of their most recent reading BEFORE
        # the selected period — used to auto-fill "ancien" for a new month.
        sel = year * 12 + month
        prev_rows = db.execute(
            '''SELECT r.customer_id, r.new_reading
               FROM readings r
               WHERE (r.year * 12 + r.month) = (
                   SELECT MAX(r2.year * 12 + r2.month) FROM readings r2
                   WHERE r2.customer_id = r.customer_id
                     AND (r2.year * 12 + r2.month) < ?
               )''', (sel,)
        ).fetchall()
        prev_map = {row['customer_id']: row['new_reading'] for row in prev_rows}

        result = []
        for c in customers:
            entry = {'customer': dict(c)}
            entry['reading'] = reading_map.get(c['id'])
            entry['prev_new'] = prev_map.get(c['id'])   # previous month's "nouveau"
            result.append(entry)
        return jsonify(result)
    finally:
        db.close()


@readings_bp.route('/api/readings', methods=['POST'])
@login_required
def save_reading():
    """Save (or update) a single reading and auto-generate the bill."""
    data = request.get_json()
    required = ['customer_id', 'year', 'month', 'old_reading', 'new_reading', 'billing_round']
    for f in required:
        if f not in data:
            return jsonify({'error': f'الحقل {f} مطلوب / Champ {f} requis'}), 400

    cid = data['customer_id']
    year = data['year']
    month = data['month']
    old_r = float(data['old_reading'])
    new_r = float(data['new_reading'])
    billing_round = int(data['billing_round'])
    is_repl = bool(data.get('is_meter_replacement'))
    old_final = _opt_float(data.get('old_final_reading'))
    new_start = _opt_float(data.get('new_start_reading'))
    if not is_repl:
        old_final = new_start = None   # ignore stray values when flag is off

    consumption, cons_err = _reading_consumption(old_r, new_r, is_repl, old_final, new_start)
    if cons_err:
        return jsonify({'error': cons_err}), 400

    issue_date = data.get('issue_date') or date.today().isoformat()
    due_date = data.get('due_date') or (date.fromisoformat(issue_date) + timedelta(days=10)).isoformat()
    installments = 0  # Acomptes removed from the billing model (column kept, not charged)
    late_fees = float(data.get('late_fees', 0))

    db = get_db()
    try:
        # Validate customer exists
        customer = db.execute('SELECT id FROM customers WHERE id=? AND active=1 AND deleted_at IS NULL', (cid,)).fetchone()
        if not customer:
            return jsonify({'error': 'الزبون غير موجود أو غير نشط / Client introuvable ou inactif'}), 404

        tariff = db.execute('SELECT * FROM tariffs ORDER BY id DESC LIMIT 1').fetchone()
        tariff = dict(tariff)

        water_charge, maintenance, amount_due = _compute_bill(consumption, tariff, late_fees)

        # Upsert reading
        existing = db.execute(
            'SELECT id FROM readings WHERE customer_id=? AND year=? AND month=?',
            (cid, year, month)
        ).fetchone()

        if existing:
            reading_id = existing['id']
            if _locked_for_operator(db, reading_id):
                return jsonify({'error': 'هذه الفاتورة مؤداة — التعديل للمسؤول فقط / '
                          'Facture déjà payée — seul l\'administrateur peut la modifier'}), 403
            db.execute(
                '''UPDATE readings SET old_reading=?, new_reading=?, billing_round=?,
                   issue_date=?, due_date=?, tariff_id=?,
                   is_meter_replacement=?, old_final_reading=?, new_start_reading=? WHERE id=?''',
                (old_r, new_r, billing_round, issue_date, due_date, tariff['id'],
                 1 if is_repl else 0, old_final, new_start, reading_id)
            )
            # Update bill — keep any penalty already applied to it in the total.
            pen_row = db.execute('SELECT penalty_amount FROM bills WHERE reading_id=?', (reading_id,)).fetchone()
            pen = pen_row['penalty_amount'] if pen_row else 0
            db.execute(
                '''UPDATE bills SET water_charge=?, maintenance=?, installments=?, late_fees=?,
                   amount_due=? WHERE reading_id=?''',
                (water_charge, maintenance, installments, late_fees, round(amount_due + pen, 2), reading_id)
            )
            _refresh_status_and_audit(db, reading_id, f'{old_r} -> {new_r} ({consumption} m3)')
        else:
            cur = db.execute(
                '''INSERT INTO readings (customer_id, billing_round, year, month,
                   old_reading, new_reading, tariff_id, issue_date, due_date,
                   is_meter_replacement, old_final_reading, new_start_reading)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?)''',
                (cid, billing_round, year, month, old_r, new_r, tariff['id'], issue_date, due_date,
                 1 if is_repl else 0, old_final, new_start)
            )
            reading_id = cur.lastrowid
            db.execute(
                '''INSERT INTO bills (reading_id, customer_id, water_charge, maintenance,
                   installments, late_fees, amount_due)
                   VALUES (?,?,?,?,?,?,?)''',
                (reading_id, cid, water_charge, maintenance, installments, late_fees, amount_due)
            )

        db.commit()

        row = db.execute(
            '''SELECT r.*, b.id as bill_id, b.amount_due, b.amount_paid, b.status as bill_status,
                      b.water_charge, b.maintenance, b.installments, b.late_fees
               FROM readings r JOIN bills b ON b.reading_id=r.id
               WHERE r.id=?''', (reading_id,)
        ).fetchone()
        result = dict(row)
        result['consumption'] = consumption
        return jsonify(result), 201 if not existing else 200
    finally:
        db.close()


@readings_bp.route('/api/readings/batch', methods=['POST'])
@login_required
def save_batch():
    """Save multiple readings at once (one full month's data entry)."""
    data = request.get_json()
    readings = data.get('readings', [])
    if not readings:
        return jsonify({'error': 'لا توجد قراءات / Aucune lecture'}), 400

    saved, errors = [], []
    for item in readings:
        if not item.get('old_reading') and item.get('old_reading') != 0:
            continue
        if not item.get('new_reading') and item.get('new_reading') != 0:
            continue
        db = get_db()
        try:
            cid = item['customer_id']
            year = item['year']
            month = item['month']
            old_r = float(item['old_reading'])
            new_r = float(item['new_reading'])
            billing_round = int(item.get('billing_round', 1))
            installments = 0  # Acomptes removed from the billing model
            late_fees = float(item.get('late_fees', 0))
            issue_date = item.get('issue_date') or date.today().isoformat()
            due_date = item.get('due_date') or (date.fromisoformat(issue_date) + timedelta(days=10)).isoformat()
            is_repl = bool(item.get('is_meter_replacement'))
            old_final = _opt_float(item.get('old_final_reading'))
            new_start = _opt_float(item.get('new_start_reading'))
            if not is_repl:
                old_final = new_start = None

            consumption, cons_err = _reading_consumption(old_r, new_r, is_repl, old_final, new_start)
            if cons_err:
                errors.append({'customer_id': cid, 'error': cons_err})
                continue

            tariff = db.execute('SELECT * FROM tariffs ORDER BY id DESC LIMIT 1').fetchone()
            tariff = dict(tariff)
            water_charge, maintenance, amount_due = _compute_bill(consumption, tariff, late_fees)

            existing = db.execute(
                'SELECT id FROM readings WHERE customer_id=? AND year=? AND month=?',
                (cid, year, month)
            ).fetchone()

            if existing:
                reading_id = existing['id']
                if _locked_for_operator(db, reading_id):
                    errors.append({'customer_id': cid, 'error': 'هذه الفاتورة مؤداة — التعديل للمسؤول فقط / '
                          'Facture déjà payée — seul l\'administrateur peut la modifier'})
                    continue
                db.execute(
                    '''UPDATE readings SET old_reading=?, new_reading=?, billing_round=?, issue_date=?, due_date=?,
                       is_meter_replacement=?, old_final_reading=?, new_start_reading=? WHERE id=?''',
                    (old_r, new_r, billing_round, issue_date, due_date,
                     1 if is_repl else 0, old_final, new_start, reading_id)
                )
                pen_row = db.execute('SELECT penalty_amount FROM bills WHERE reading_id=?', (reading_id,)).fetchone()
                pen = pen_row['penalty_amount'] if pen_row else 0
                db.execute(
                    'UPDATE bills SET water_charge=?, maintenance=?, installments=?, late_fees=?, amount_due=? WHERE reading_id=?',
                    (water_charge, maintenance, installments, late_fees, round(amount_due + pen, 2), reading_id)
                )
                _refresh_status_and_audit(db, reading_id, f'{old_r} -> {new_r} ({consumption} m3)')
            else:
                cur = db.execute(
                    '''INSERT INTO readings (customer_id, billing_round, year, month, old_reading, new_reading,
                       tariff_id, issue_date, due_date, is_meter_replacement, old_final_reading, new_start_reading)
                       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)''',
                    (cid, billing_round, year, month, old_r, new_r, tariff['id'], issue_date, due_date,
                     1 if is_repl else 0, old_final, new_start)
                )
                reading_id = cur.lastrowid
                db.execute(
                    'INSERT INTO bills (reading_id, customer_id, water_charge, maintenance, installments, late_fees, amount_due) VALUES (?,?,?,?,?,?,?)',
                    (reading_id, cid, water_charge, maintenance, installments, late_fees, amount_due)
                )

            db.commit()
            saved.append({'customer_id': cid, 'reading_id': reading_id})
        except Exception:
            errors.append({'customer_id': item.get('customer_id'),
                           'error': 'قراءة غير صالحة / Relevé invalide'})
        finally:
            db.close()

    return jsonify({'saved': len(saved), 'errors': errors})
