from flask import Blueprint, request, jsonify, session
from database import get_db

admin_bp = Blueprint('admin', __name__)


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


def audit(db, action, entity=None, entity_id=None, detail=None):
    try:
        db.execute(
            'INSERT INTO audit_log (user_id, action, entity, entity_id, detail) VALUES (?,?,?,?,?)',
            (session.get('user_id'), action, entity, entity_id, detail)
        )
    except Exception:
        pass


# ── Users ────────────────────────────────────────────────────────────────────

@admin_bp.route('/api/admin/users', methods=['GET'])
@admin_required
def list_users():
    db = get_db()
    try:
        rows = db.execute('SELECT id, username, role FROM users ORDER BY id').fetchall()
        return jsonify([dict(r) for r in rows])
    finally:
        db.close()


@admin_bp.route('/api/admin/users/<int:uid>/password', methods=['PUT'])
@admin_required
def change_password(uid):
    data = request.get_json()
    new_pw = (data or {}).get('password', '').strip()
    if len(new_pw) < 4:
        return jsonify({'error': 'كلمة المرور يجب أن تكون 4 أحرف على الأقل / Minimum 4 caractères'}), 400
    db = get_db()
    try:
        row = db.execute('SELECT id, username FROM users WHERE id=?', (uid,)).fetchone()
        if not row:
            return jsonify({'error': 'المستخدم غير موجود / Utilisateur introuvable'}), 404
        db.execute('UPDATE users SET password=? WHERE id=?', (new_pw, uid))
        audit(db, 'change_password', 'user', uid, f'Password changed for {row["username"]}')
        db.commit()
        return jsonify({'ok': True})
    finally:
        db.close()


@admin_bp.route('/api/admin/users/<int:uid>/role', methods=['PUT'])
@admin_required
def change_role(uid):
    data = request.get_json()
    new_role = (data or {}).get('role', '').strip()
    if new_role not in ('admin', 'operator'):
        return jsonify({'error': 'الدور غير صالح / Rôle invalide'}), 400
    if uid == session.get('user_id'):
        return jsonify({'error': 'لا يمكنك تغيير دورك الخاص / Impossible de changer votre propre rôle'}), 400
    db = get_db()
    try:
        row = db.execute('SELECT id, username FROM users WHERE id=?', (uid,)).fetchone()
        if not row:
            return jsonify({'error': 'المستخدم غير موجود / Utilisateur introuvable'}), 404
        db.execute('UPDATE users SET role=? WHERE id=?', (new_role, uid))
        audit(db, 'change_role', 'user', uid, f'Role changed to {new_role} for {row["username"]}')
        db.commit()
        return jsonify({'ok': True})
    finally:
        db.close()


# ── Tariffs ───────────────────────────────────────────────────────────────────

@admin_bp.route('/api/admin/tariffs', methods=['GET'])
@admin_required
def list_tariffs():
    db = get_db()
    try:
        rows = db.execute('SELECT * FROM tariffs ORDER BY id DESC').fetchall()
        return jsonify([dict(r) for r in rows])
    finally:
        db.close()


@admin_bp.route('/api/admin/tariffs', methods=['POST'])
@admin_required
def add_tariff():
    data = request.get_json() or {}
    try:
        price = float(data.get('price_per_m3', 0))
        maint = float(data.get('maintenance_fee', 0))
        memb  = float(data.get('membership_fee', 0))
        eff   = str(data.get('effective_from', '')).strip()
    except (TypeError, ValueError):
        return jsonify({'error': 'قيم غير صالحة / Valeurs invalides'}), 400

    if price <= 0 or maint < 0 or not eff:
        return jsonify({'error': 'السعر والتاريخ مطلوبان / Prix et date requis'}), 400

    db = get_db()
    try:
        cur = db.execute(
            'INSERT INTO tariffs (price_per_m3, maintenance_fee, membership_fee, effective_from) VALUES (?,?,?,?)',
            (price, maint, memb, eff)
        )
        audit(db, 'add_tariff', 'tariff', cur.lastrowid,
              f'{price} DH/m3, maint={maint}, eff={eff}')
        db.commit()
        row = db.execute('SELECT * FROM tariffs WHERE id=?', (cur.lastrowid,)).fetchone()
        return jsonify(dict(row)), 201
    finally:
        db.close()


# ── Audit log ─────────────────────────────────────────────────────────────────

@admin_bp.route('/api/admin/audit', methods=['GET'])
@admin_required
def audit_log():
    limit = min(int(request.args.get('limit', 100)), 500)
    offset = int(request.args.get('offset', 0))
    db = get_db()
    try:
        rows = db.execute(
            '''SELECT a.*, u.username
               FROM audit_log a
               LEFT JOIN users u ON u.id = a.user_id
               ORDER BY a.id DESC LIMIT ? OFFSET ?''',
            (limit, offset)
        ).fetchall()
        total = db.execute('SELECT COUNT(*) FROM audit_log').fetchone()[0]
        return jsonify({'entries': [dict(r) for r in rows], 'total': total})
    finally:
        db.close()


# ── DB stats (for admin dashboard) ───────────────────────────────────────────

@admin_bp.route('/api/admin/stats', methods=['GET'])
@admin_required
def admin_stats():
    db = get_db()
    try:
        customers = db.execute('SELECT COUNT(*) FROM customers WHERE deleted_at IS NULL').fetchone()[0]
        active    = db.execute('SELECT COUNT(*) FROM customers WHERE active=1 AND deleted_at IS NULL').fetchone()[0]
        readings  = db.execute('SELECT COUNT(*) FROM readings').fetchone()[0]
        bills     = db.execute('SELECT COUNT(*) FROM bills').fetchone()[0]
        payments  = db.execute('SELECT COUNT(*) FROM payments').fetchone()[0]
        audit_entries = db.execute('SELECT COUNT(*) FROM audit_log').fetchone()[0]
        current_tariff = db.execute('SELECT * FROM tariffs ORDER BY id DESC LIMIT 1').fetchone()
        return jsonify({
            'customers': customers,
            'active_customers': active,
            'readings': readings,
            'bills': bills,
            'payments': payments,
            'audit_entries': audit_entries,
            'current_tariff': dict(current_tariff) if current_tariff else None,
        })
    finally:
        db.close()
