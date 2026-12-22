from flask import Blueprint, request, jsonify, session
from database import get_db

customers_bp = Blueprint('customers', __name__)

def login_required(f):
    from functools import wraps
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user_id' not in session:
            return jsonify({'error': 'غير مصرح / Non autorisé'}), 401
        return f(*args, **kwargs)
    return decorated

def admin_required(f):
    from functools import wraps
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user_id' not in session:
            return jsonify({'error': 'غير مصرح / Non autorisé'}), 401
        if session.get('role') != 'admin':
            return jsonify({'error': 'للمسؤول فقط / Réservé à l\'administrateur'}), 403
        return f(*args, **kwargs)
    return decorated


@customers_bp.route('/api/customers', methods=['GET'])
@login_required
def list_customers():
    q = request.args.get('q', '').strip()
    active = request.args.get('active', '')
    db = get_db()
    try:
        sql = 'SELECT * FROM customers WHERE deleted_at IS NULL'
        params = []
        if q:
            sql += ' AND (name LIKE ? OR meter_number LIKE ? OR id LIKE ?)'
            params += [f'%{q}%', f'%{q}%', f'%{q}%']
        if active in ('0', '1'):
            sql += ' AND active = ?'
            params.append(int(active))
        sql += ' ORDER BY id'
        rows = db.execute(sql, params).fetchall()
        return jsonify([dict(r) for r in rows])
    finally:
        db.close()


@customers_bp.route('/api/customers', methods=['POST'])
@login_required
def add_customer():
    data = request.get_json()
    if not data or not data.get('name') or not data.get('meter_number'):
        return jsonify({'error': 'الاسم ورقم العداد مطلوبان / Nom et N° compteur requis'}), 400
    db = get_db()
    try:
        # Use explicit id if provided (to match Excel sequential numbering)
        cid = data.get('id') or None
        db.execute(
            'INSERT INTO customers (id, meter_number, name, address, phone, active) VALUES (?,?,?,?,?,?)',
            (cid, data['meter_number'], data['name'],
             data.get('address', ''), data.get('phone', ''),
             int(data.get('active', 1)))
        )
        row = db.execute('SELECT * FROM customers WHERE meter_number=?', (data['meter_number'],)).fetchone()
        db.execute('INSERT INTO audit_log (user_id, action, entity, entity_id, detail) VALUES (?,?,?,?,?)',
                   (session.get('user_id'), 'add_customer', 'customer', row['id'], data['name']))
        db.commit()
        return jsonify(dict(row)), 201
    except Exception as e:
        if 'UNIQUE' in str(e):
            return jsonify({'error': 'رقم العداد مستخدم مسبقاً / N° compteur déjà utilisé'}), 409
        return jsonify({'error': 'خطأ في الإضافة / Erreur lors de l\'ajout'}), 500
    finally:
        db.close()


@customers_bp.route('/api/customers/<int:cid>', methods=['GET'])
@login_required
def get_customer(cid):
    db = get_db()
    try:
        row = db.execute('SELECT * FROM customers WHERE id=? AND deleted_at IS NULL', (cid,)).fetchone()
        if not row:
            return jsonify({'error': 'الزبون غير موجود / Client introuvable'}), 404
        return jsonify(dict(row))
    finally:
        db.close()


@customers_bp.route('/api/customers/<int:cid>', methods=['PUT'])
@login_required
def update_customer(cid):
    data = request.get_json()
    if not data:
        return jsonify({'error': 'لا توجد بيانات / Aucune donnée'}), 400
    db = get_db()
    try:
        row = db.execute('SELECT id FROM customers WHERE id=? AND deleted_at IS NULL', (cid,)).fetchone()
        if not row:
            return jsonify({'error': 'الزبون غير موجود / Client introuvable'}), 404
        db.execute(
            '''UPDATE customers SET name=?, meter_number=?, address=?, phone=?, active=?
               WHERE id=?''',
            (data.get('name'), data.get('meter_number'),
             data.get('address', ''), data.get('phone', ''),
             int(data.get('active', 1)), cid)
        )
        db.execute('INSERT INTO audit_log (user_id, action, entity, entity_id, detail) VALUES (?,?,?,?,?)',
                   (session.get('user_id'), 'edit_customer', 'customer', cid, data.get('name')))
        db.commit()
        row = db.execute('SELECT * FROM customers WHERE id=?', (cid,)).fetchone()
        return jsonify(dict(row))
    except Exception as e:
        if 'UNIQUE' in str(e):
            return jsonify({'error': 'رقم العداد مستخدم مسبقاً / N° compteur déjà utilisé'}), 409
        return jsonify({'error': 'خطأ في التحديث / Erreur de mise à jour'}), 500
    finally:
        db.close()


@customers_bp.route('/api/customers/<int:cid>', methods=['DELETE'])
@admin_required
def delete_customer(cid):
    """Soft delete (admin only). The customer is hidden from every list, bill
    and report but its rows (and historical bills/payments) are preserved."""
    db = get_db()
    try:
        row = db.execute('SELECT id, name FROM customers WHERE id=? AND deleted_at IS NULL',
                         (cid,)).fetchone()
        if not row:
            return jsonify({'error': 'الزبون غير موجود / Client introuvable'}), 404
        from datetime import datetime
        db.execute('UPDATE customers SET deleted_at=?, active=0 WHERE id=?',
                   (datetime.now().isoformat(timespec='seconds'), cid))
        db.execute('INSERT INTO audit_log (user_id, action, entity, entity_id, detail) VALUES (?,?,?,?,?)',
                   (session.get('user_id'), 'delete_customer', 'customer', cid, row['name']))
        db.commit()
        return jsonify({'ok': True})
    finally:
        db.close()
