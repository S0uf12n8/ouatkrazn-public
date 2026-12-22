from flask import Blueprint, jsonify, session
from database import get_db

dashboard_bp = Blueprint('dashboard', __name__)


def login_required(f):
    from functools import wraps
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user_id' not in session:
            return jsonify({'error': 'غير مصرح / Non autorisé'}), 401
        return f(*args, **kwargs)
    return decorated


@dashboard_bp.route('/api/dashboard/stats', methods=['GET'])
@login_required
def stats():
    db = get_db()
    try:
        total_customers = db.execute(
            'SELECT COUNT(*) FROM customers WHERE deleted_at IS NULL'
        ).fetchone()[0]

        bills_this_month = db.execute(
            "SELECT COUNT(*) FROM bills b JOIN customers c ON c.id=b.customer_id "
            "WHERE strftime('%Y-%m', b.created_at) = strftime('%Y-%m', 'now') AND c.deleted_at IS NULL"
        ).fetchone()[0]

        collected_this_month = db.execute(
            "SELECT COALESCE(SUM(p.amount), 0) FROM payments p JOIN customers c ON c.id=p.customer_id "
            "WHERE strftime('%Y-%m', p.paid_at) = strftime('%Y-%m', 'now') AND c.deleted_at IS NULL"
        ).fetchone()[0]

        outstanding = db.execute(
            "SELECT COALESCE(SUM(b.amount_due - b.amount_paid), 0) FROM bills b "
            "JOIN customers c ON c.id=b.customer_id WHERE b.status != 'paid' AND c.deleted_at IS NULL"
        ).fetchone()[0]

        return jsonify({
            'total_customers': total_customers,
            'bills_this_month': bills_this_month,
            'collected_this_month': round(float(collected_this_month), 2),
            'outstanding': round(float(outstanding), 2),
        })
    finally:
        db.close()
