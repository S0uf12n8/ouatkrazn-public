from flask import Blueprint, request, jsonify, session, send_file
from database import get_db
from routes.readings import bill_status
from datetime import datetime
import io

payments_bp = Blueprint('payments', __name__)

MONTHS_AR = ['','يناير','فبراير','مارس','أبريل','ماي','يونيو',
             'يوليوز','غشت','شتنبر','أكتوبر','نونبر','دجنبر']
MONTHS_FR = ['','Janvier','Février','Mars','Avril','Mai','Juin',
             'Juillet','Août','Septembre','Octobre','Novembre','Décembre']

# Query joining a payment to everything a receipt needs.
_RECU_SELECT = '''
    SELECT p.*, c.name as customer_name, c.meter_number,
           r.year, r.month, r.billing_round, r.old_reading, r.new_reading,
           r.issue_date, r.due_date,
           b.water_charge, b.maintenance, b.late_fees, b.penalty_amount,
           b.amount_due, b.amount_paid, b.status
    FROM payments p
    JOIN customers c ON c.id=p.customer_id
    JOIN bills b ON b.id=p.bill_id
    JOIN readings r ON r.id=b.reading_id
    WHERE c.deleted_at IS NULL
'''

def login_required(f):
    from functools import wraps
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user_id' not in session:
            return jsonify({'error': 'غير مصرح / Non autorisé'}), 401
        return f(*args, **kwargs)
    return decorated


@payments_bp.route('/api/payments', methods=['GET'])
@login_required
def list_payments():
    customer_id = request.args.get('customer_id', type=int)
    bill_id = request.args.get('bill_id', type=int)
    year = request.args.get('year', type=int)
    month = request.args.get('month', type=int)
    q = request.args.get('q', '').strip()
    db = get_db()
    try:
        sql = '''
            SELECT p.*, c.name as customer_name, c.meter_number,
                   b.amount_due, b.status as bill_status,
                   r.year, r.month, r.billing_round
            FROM payments p
            JOIN customers c ON c.id=p.customer_id
            JOIN bills b ON b.id=p.bill_id
            JOIN readings r ON r.id=b.reading_id
            WHERE c.deleted_at IS NULL
        '''
        params = []
        if customer_id:
            sql += ' AND p.customer_id=?'; params.append(customer_id)
        if bill_id:
            sql += ' AND p.bill_id=?'; params.append(bill_id)
        if year:
            sql += ' AND r.year=?'; params.append(year)
        if month:
            sql += ' AND r.month=?'; params.append(month)
        if q:
            sql += ' AND (c.name LIKE ? OR c.meter_number LIKE ?)'
            params += [f'%{q}%', f'%{q}%']
        sql += ' ORDER BY p.paid_at DESC'
        rows = db.execute(sql, params).fetchall()
        return jsonify([dict(r) for r in rows])
    finally:
        db.close()


@payments_bp.route('/api/payments', methods=['POST'])
@login_required
def add_payment():
    data = request.get_json()
    if not data or not data.get('bill_id') or not data.get('amount'):
        return jsonify({'error': 'رقم الفاتورة والمبلغ مطلوبان / N° facture et montant requis'}), 400

    bill_id = int(data['bill_id'])
    amount = float(data['amount'])
    if amount <= 0:
        return jsonify({'error': 'المبلغ يجب أن يكون موجباً / Le montant doit être positif'}), 400

    paid_at = data.get('paid_at') or datetime.now().isoformat(timespec='seconds')
    notes = data.get('notes', '')

    db = get_db()
    try:
        bill = db.execute(
            'SELECT * FROM bills WHERE id=?', (bill_id,)
        ).fetchone()
        if not bill:
            return jsonify({'error': 'الفاتورة غير موجودة / Facture introuvable'}), 404
        bill = dict(bill)

        remaining = round(bill['amount_due'] - bill['amount_paid'], 2)
        if amount > remaining + 0.01:
            return jsonify({
                'error': f'المبلغ يتجاوز المتبقي ({remaining:.2f} DH) / Montant dépasse le reste dû ({remaining:.2f} DH)'
            }), 400

        db.execute(
            'INSERT INTO payments (bill_id, customer_id, amount, paid_at, notes) VALUES (?,?,?,?,?)',
            (bill_id, bill['customer_id'], amount, paid_at, notes)
        )

        new_paid = round(bill['amount_paid'] + amount, 2)
        new_status = bill_status(new_paid, bill['amount_due'])

        db.execute(
            'UPDATE bills SET amount_paid=?, status=? WHERE id=?',
            (new_paid, new_status, bill_id)
        )
        db.execute('INSERT INTO audit_log (user_id, action, entity, entity_id, detail) VALUES (?,?,?,?,?)',
                   (session.get('user_id'), 'add_payment', 'bill', bill_id,
                    f'{amount} DH -> status={new_status}'))
        db.commit()

        updated_bill = db.execute('SELECT * FROM bills WHERE id=?', (bill_id,)).fetchone()
        return jsonify({
            'ok': True,
            'bill': dict(updated_bill),
            'payment': {'bill_id': bill_id, 'amount': amount, 'paid_at': paid_at}
        }), 201
    finally:
        db.close()


@payments_bp.route('/api/payments/<int:pid>', methods=['DELETE'])
@login_required
def delete_payment(pid):
    if session.get('role') != 'admin':
        return jsonify({'error': 'للمسؤول فقط / Réservé à l\'administrateur'}), 403
    db = get_db()
    try:
        payment = db.execute('SELECT * FROM payments WHERE id=?', (pid,)).fetchone()
        if not payment:
            return jsonify({'error': 'الدفع غير موجود / Paiement introuvable'}), 404
        payment = dict(payment)

        # Recompute bill paid amount
        db.execute('DELETE FROM payments WHERE id=?', (pid,))
        total_paid = db.execute(
            'SELECT COALESCE(SUM(amount),0) FROM payments WHERE bill_id=?', (payment['bill_id'],)
        ).fetchone()[0]
        bill = db.execute('SELECT amount_due FROM bills WHERE id=?', (payment['bill_id'],)).fetchone()
        status = bill_status(total_paid, bill['amount_due'])
        db.execute('UPDATE bills SET amount_paid=?, status=? WHERE id=?',
                   (total_paid, status, payment['bill_id']))
        db.execute('INSERT INTO audit_log (user_id, action, entity, entity_id, detail) VALUES (?,?,?,?,?)',
                   (session.get('user_id'), 'delete_payment', 'bill', payment['bill_id'],
                    f"payment #{pid} {payment['amount']} DH removed -> status={status}"))
        db.commit()
        return jsonify({'ok': True})
    finally:
        db.close()


@payments_bp.route('/api/payments/<int:pid>', methods=['PUT'])
@login_required
def edit_payment(pid):
    """Admin only: correct a recorded payment (amount / date / notes)."""
    if session.get('role') != 'admin':
        return jsonify({'error': 'للمسؤول فقط / Réservé à l\'administrateur'}), 403
    data = request.get_json(silent=True) or {}
    db = get_db()
    try:
        payment = db.execute('SELECT * FROM payments WHERE id=?', (pid,)).fetchone()
        if not payment:
            return jsonify({'error': 'الأداء غير موجود / Paiement introuvable'}), 404
        payment = dict(payment)
        try:
            amount = round(float(data.get('amount', payment['amount'])), 2)
        except (TypeError, ValueError):
            return jsonify({'error': 'مبلغ غير صالح / Montant invalide'}), 400
        if amount <= 0:
            return jsonify({'error': 'المبلغ يجب أن يكون موجباً / Le montant doit être positif'}), 400
        paid_at = (data.get('paid_at') or payment['paid_at'] or '').strip()
        try:
            datetime.fromisoformat(paid_at)
        except ValueError:
            return jsonify({'error': 'تاريخ غير صالح / Date invalide'}), 400
        notes = data.get('notes', payment['notes']) or ''

        bill = db.execute('SELECT amount_due FROM bills WHERE id=?', (payment['bill_id'],)).fetchone()
        others = db.execute('SELECT COALESCE(SUM(amount),0) FROM payments WHERE bill_id=? AND id<>?',
                            (payment['bill_id'], pid)).fetchone()[0]
        remaining = round(bill['amount_due'] - others, 2)
        if amount > remaining + 0.01:
            return jsonify({'error': f'المبلغ يتجاوز المتبقي ({remaining:.2f} DH) / '
                                     f'Montant dépasse le reste dû ({remaining:.2f} DH)'}), 400

        db.execute('UPDATE payments SET amount=?, paid_at=?, notes=? WHERE id=?',
                   (amount, paid_at, notes, pid))
        total_paid = round(others + amount, 2)
        status = bill_status(total_paid, bill['amount_due'])
        db.execute('UPDATE bills SET amount_paid=?, status=? WHERE id=?',
                   (total_paid, status, payment['bill_id']))
        db.execute('INSERT INTO audit_log (user_id, action, entity, entity_id, detail) VALUES (?,?,?,?,?)',
                   (session.get('user_id'), 'edit_payment', 'bill', payment['bill_id'],
                    f"payment #{pid}: {payment['amount']} -> {amount} DH, {payment['paid_at']} -> {paid_at}"))
        db.commit()
        return jsonify({'ok': True, 'status': status, 'amount_paid': total_paid})
    finally:
        db.close()


# ── Reçu de paiement (payment receipts) ──────────────────────────────────────

@payments_bp.route('/api/payments/<int:pid>/recu', methods=['GET'])
@login_required
def payment_recu(pid):
    """Single payment receipt — one receipt at the top of an A4 page."""
    db = get_db()
    try:
        row = db.execute(_RECU_SELECT + ' AND p.id=?', (pid,)).fetchone()
        if not row:
            return jsonify({'error': 'الأداء غير موجود / Paiement introuvable'}), 404
        p = dict(row)
    finally:
        db.close()
    pdf_bytes = _generate_recu_pdf([p])
    return send_file(io.BytesIO(pdf_bytes), mimetype='application/pdf',
                     as_attachment=False, download_name=f'recu_{pid:04d}.pdf')


@payments_bp.route('/api/payments/recu-all', methods=['GET'])
@login_required
def payment_recu_all():
    """Receipts, 3 per A4 page: all of a month/year, or a selection (?ids=1,2,3)."""
    from routes.bills import _parse_ids
    year  = request.args.get('year',  type=int)
    month = request.args.get('month', type=int)
    ids   = _parse_ids(request.args.get('ids'))
    if not ids and (not year or not month):
        return jsonify({'error': 'اختر وصلا واحدا على الأقل / Sélectionnez au moins un reçu'}), 400
    db = get_db()
    try:
        if ids:
            sql = _RECU_SELECT + f" AND p.id IN ({','.join('?' * len(ids))}) ORDER BY p.paid_at, p.id"
            rows = db.execute(sql, ids).fetchall()
        else:
            sql = _RECU_SELECT + ' AND r.year=? AND r.month=? ORDER BY p.paid_at, p.id'
            rows = db.execute(sql, (year, month)).fetchall()
    finally:
        db.close()
    if not rows:
        return jsonify({'error': 'Aucun paiement pour cette période'}), 404
    pdf_bytes = _generate_recu_pdf([dict(r) for r in rows])
    return send_file(io.BytesIO(pdf_bytes), mimetype='application/pdf',
                     as_attachment=False, download_name='recus_selection.pdf' if ids else f'recus_{year}_{month:02d}.pdf')


def _generate_recu_pdf(payments_list):
    """3 receipts per A4 page, drawn with the bill (facture) template so both
    documents always look the same."""
    from routes.bills import (_new_avis_pdf, _draw_avis_slip, _PAGE_M, _GUTTER,
                              _SLIP_W, _SLIP_H, BLACK)
    pdf = _new_avis_pdf()
    for page_start in range(0, len(payments_list), 3):
        pdf.add_page()
        page = payments_list[page_start:page_start + 3]
        for idx, p in enumerate(page):
            sy = _PAGE_M + idx * (_SLIP_H + _GUTTER)
            _draw_avis_slip(pdf, p, _PAGE_M, sy, _SLIP_W, _SLIP_H, receipt={
                'id': p['id'], 'amount': p['amount'],
                'paid_at': (p.get('paid_at') or '')[:10],
            })
        pdf.set_draw_color(*BLACK); pdf.set_line_width(0.2)
        for gap_idx in range(1, len(page)):
            cut_y = _PAGE_M + gap_idx * _SLIP_H + (gap_idx - 0.5) * _GUTTER
            pdf.line(_PAGE_M, cut_y, 210 - _PAGE_M, cut_y)
    return bytes(pdf.output())
