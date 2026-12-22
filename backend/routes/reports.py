from flask import Blueprint, request, jsonify, session, send_file
from database import get_db
import io

reports_bp = Blueprint('reports', __name__)

def login_required(f):
    from functools import wraps
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user_id' not in session:
            return jsonify({'error': 'غير مصرح / Non autorisé'}), 401
        return f(*args, **kwargs)
    return decorated


@reports_bp.route('/api/reports/annual', methods=['GET'])
@login_required
def annual_report():
    year = request.args.get('year', type=int)
    if not year:
        return jsonify({'error': 'السنة مطلوبة / Année requise'}), 400
    db = get_db()
    try:
        months = []
        for month in range(1, 13):
            row = db.execute('''
                SELECT
                    COUNT(DISTINCT b.customer_id) as customers_billed,
                    COALESCE(SUM(b.amount_due), 0) as total_due,
                    COALESCE(SUM(b.amount_paid), 0) as total_paid,
                    COALESCE(SUM(b.amount_due - b.amount_paid), 0) as outstanding,
                    COALESCE(SUM(r.new_reading - r.old_reading), 0) as total_consumption
                FROM bills b
                JOIN customers c ON c.id = b.customer_id AND c.deleted_at IS NULL
                JOIN readings r ON r.id = b.reading_id
                WHERE r.year=? AND r.month=?
            ''', (year, month)).fetchone()
            exp = db.execute(
                'SELECT COALESCE(SUM(amount),0) as total FROM expenses WHERE year=? AND month=?',
                (year, month)
            ).fetchone()
            months.append({
                'month': month,
                **dict(row),
                'expenses': exp['total'],
                'net': round(row['total_paid'] - exp['total'], 2)
            })

        totals = db.execute('''
            SELECT
                COALESCE(SUM(b.amount_due), 0) as total_due,
                COALESCE(SUM(b.amount_paid), 0) as total_paid,
                COALESCE(SUM(b.amount_due - b.amount_paid), 0) as outstanding,
                COUNT(DISTINCT b.customer_id) as unique_customers,
                COALESCE(SUM(r.new_reading - r.old_reading), 0) as total_consumption
            FROM bills b
            JOIN customers c ON c.id = b.customer_id AND c.deleted_at IS NULL
            JOIN readings r ON r.id = b.reading_id
            WHERE r.year=?
        ''', (year,)).fetchone()

        total_expenses = db.execute(
            'SELECT COALESCE(SUM(amount),0) FROM expenses WHERE year=?', (year,)
        ).fetchone()[0]

        return jsonify({
            'year': year,
            'months': months,
            'totals': dict(totals),
            'total_expenses': total_expenses,
            'net_balance': round(totals['total_paid'] - total_expenses, 2)
        })
    finally:
        db.close()


@reports_bp.route('/api/reports/outstanding', methods=['GET'])
@login_required
def outstanding_report():
    db = get_db()
    try:
        rows = db.execute('''
            SELECT c.id, c.name, c.meter_number,
                   COUNT(b.id) as unpaid_count,
                   COALESCE(SUM(b.amount_due - b.amount_paid), 0) as total_outstanding
            FROM customers c
            JOIN bills b ON b.customer_id = c.id
            WHERE b.status != 'paid' AND c.deleted_at IS NULL
            GROUP BY c.id
            ORDER BY total_outstanding DESC
        ''').fetchall()
        return jsonify([dict(r) for r in rows])
    finally:
        db.close()


@reports_bp.route('/api/reports/tariffs', methods=['GET'])
@login_required
def list_tariffs():
    db = get_db()
    try:
        rows = db.execute('SELECT * FROM tariffs ORDER BY id').fetchall()
        return jsonify([dict(r) for r in rows])
    finally:
        db.close()


@reports_bp.route('/api/reports/tariffs', methods=['POST'])
@login_required
def update_tariff():
    if session.get('role') != 'admin':
        return jsonify({'error': 'للمسؤول فقط / Réservé à l\'administrateur'}), 403
    data = request.get_json()
    db = get_db()
    try:
        db.execute(
            '''INSERT INTO tariffs (price_per_m3, maintenance_fee, membership_fee, effective_from)
               VALUES (?,?,?,?)''',
            (float(data.get('price_per_m3', 4.0)),
             float(data.get('maintenance_fee', 10.0)),
             float(data.get('membership_fee', 1.0)),
             data.get('effective_from', ''))
        )
        db.commit()
        row = db.execute('SELECT * FROM tariffs ORDER BY id DESC LIMIT 1').fetchone()
        return jsonify(dict(row)), 201
    finally:
        db.close()


@reports_bp.route('/api/expenses', methods=['GET'])
@login_required
def list_expenses():
    year = request.args.get('year', type=int)
    db = get_db()
    try:
        sql = 'SELECT * FROM expenses WHERE 1=1'
        params = []
        if year:
            sql += ' AND year=?'; params.append(year)
        sql += ' ORDER BY year DESC, month DESC, id DESC'
        rows = db.execute(sql, params).fetchall()
        return jsonify([dict(r) for r in rows])
    finally:
        db.close()


@reports_bp.route('/api/expenses', methods=['POST'])
@login_required
def add_expense():
    data = request.get_json()
    if not data or not data.get('category') or not data.get('amount'):
        return jsonify({'error': 'الفئة والمبلغ مطلوبان / Catégorie et montant requis'}), 400
    db = get_db()
    try:
        from datetime import date
        year = data.get('year') or date.today().year
        month = data.get('month') or date.today().month
        cur = db.execute(
            'INSERT INTO expenses (year, month, category, amount, notes) VALUES (?,?,?,?,?)',
            (year, month, data['category'], float(data['amount']), data.get('notes', ''))
        )
        db.commit()
        row = db.execute('SELECT * FROM expenses WHERE id=?', (cur.lastrowid,)).fetchone()
        return jsonify(dict(row)), 201
    finally:
        db.close()


@reports_bp.route('/api/expenses/<int:eid>', methods=['DELETE'])
@login_required
def delete_expense(eid):
    if session.get('role') != 'admin':
        return jsonify({'error': 'للمسؤول فقط / Réservé à l\'administrateur'}), 403
    db = get_db()
    try:
        db.execute('DELETE FROM expenses WHERE id=?', (eid,))
        db.commit()
        return jsonify({'ok': True})
    finally:
        db.close()


@reports_bp.route('/api/reports/annual/<int:year>/pdf', methods=['GET'])
@login_required
def annual_report_pdf(year):
    db = get_db()
    try:
        months_data = []
        for month in range(1, 13):
            row = db.execute('''
                SELECT
                    COUNT(DISTINCT b.customer_id)           as customers_billed,
                    COALESCE(SUM(b.amount_due),   0)        as total_due,
                    COALESCE(SUM(b.amount_paid),  0)        as total_paid,
                    COALESCE(SUM(b.amount_due - b.amount_paid), 0) as outstanding,
                    COALESCE(SUM(r.new_reading - r.old_reading), 0) as total_consumption
                FROM bills b
                JOIN customers c ON c.id = b.customer_id AND c.deleted_at IS NULL
                JOIN readings r ON r.id = b.reading_id
                WHERE r.year=? AND r.month=?
            ''', (year, month)).fetchone()
            exp = db.execute(
                'SELECT COALESCE(SUM(amount),0) as total FROM expenses WHERE year=? AND month=?',
                (year, month)
            ).fetchone()
            months_data.append({
                'month': month,
                **dict(row),
                'expenses': exp['total'],
                'net': round(row['total_paid'] - exp['total'], 2),
            })

        totals = db.execute('''
            SELECT
                COALESCE(SUM(b.amount_due),  0) as total_due,
                COALESCE(SUM(b.amount_paid), 0) as total_paid,
                COALESCE(SUM(b.amount_due - b.amount_paid), 0) as outstanding,
                COUNT(DISTINCT b.customer_id) as unique_customers
            FROM bills b
            JOIN customers c ON c.id = b.customer_id AND c.deleted_at IS NULL
            JOIN readings r ON r.id = b.reading_id
            WHERE r.year=?
        ''', (year,)).fetchone()

        total_expenses = db.execute(
            'SELECT COALESCE(SUM(amount),0) FROM expenses WHERE year=?', (year,)
        ).fetchone()[0]

        net_balance = round(totals['total_paid'] - total_expenses, 2)
    finally:
        db.close()

    data = {
        'year': year,
        'months': months_data,
        'totals': dict(totals),
        'total_expenses': total_expenses,
        'net_balance': net_balance,
    }
    pdf_bytes = _generate_annual_pdf(data)
    return send_file(
        io.BytesIO(pdf_bytes),
        mimetype='application/pdf',
        as_attachment=False,
        download_name=f'rapport_annuel_{year}.pdf',
    )


MONTHS_FR_RPT = ['','Janvier','Février','Mars','Avril','Mai','Juin',
                 'Juillet','Août','Septembre','Octobre','Novembre','Décembre']
MONTHS_AR_RPT = ['','يناير','فبراير','مارس','أبريل','ماي','يونيو',
                 'يوليوز','غشت','شتنبر','أكتوبر','نونبر','دجنبر']


def _generate_annual_pdf(data):
    import os, sys
    from fpdf import FPDF
    from datetime import date
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    from pdf_fonts import FONT_REG, FONT_BD
    from pdf_common import draw_identity_block, ASSOC_AR, ASSOC_FR

    # Palette
    NAVY      = (30,  58,  95)
    NAVY_LT   = (44,  82, 130)
    ORANGE    = (234, 88,  12)
    SKY       = (240, 249, 255)
    MIST      = (248, 250, 252)
    SILVER    = (203, 213, 225)
    SLATE     = (100, 116, 139)
    BLACK     = (15,  23,  42)
    WHITE     = (255, 255, 255)
    GREEN     = (21, 128,  61)
    RED       = (185,  28,  28)

    year      = data['year']
    totals    = data['totals']
    months    = data['months']
    t_exp     = data['total_expenses']
    net       = data['net_balance']
    today_str = date.today().strftime('%d/%m/%Y')

    pdf = FPDF(orientation='P', unit='mm', format='A4')
    pdf.set_auto_page_break(False)
    pdf.add_page()
    pdf.add_font('F', '',  FONT_REG)
    pdf.add_font('F', 'B', FONT_BD)
    pdf.set_text_shaping(True)

    ML = 14   # left margin
    CW = 182  # content width

    y = 0

    # ══ HEADER BANNER (42mm) ══════════════════════════════════════════════
    BANNER = 42
    pdf.set_fill_color(*NAVY)
    pdf.rect(0, y, 210, BANNER, style='F')

    # Logo + association name (AR/FR) + contact, top-left
    draw_identity_block(pdf, ML, y + 5, WHITE, (200, 220, 245),
                        logo_mm=30, text_w=100, name_size=11,
                        fr_size=7, contact_size=7.5)

    # Report title — right
    pdf.set_text_color(*WHITE)
    pdf.set_font('F', 'B', 14)
    pdf.set_xy(150, y + 6)
    pdf.cell(54, 8, f'Rapport Annuel', align='R')
    pdf.set_font('F', 'B', 13)
    pdf.set_xy(150, y + 15)
    pdf.cell(54, 7, f'{year}', align='R')
    pdf.set_font('F', '', 10)
    pdf.set_xy(150, y + 24)
    pdf.cell(54, 6, 'التقرير السنوي', align='R')
    pdf.set_font('F', '', 7)
    pdf.set_xy(150, y + 32)
    pdf.cell(54, 5, f'Généré le {today_str}', align='R')

    y += BANNER + 6

    # ══ SUMMARY CARDS (2x2 grid) ══════════════════════════════════════════
    CARD_W = (CW - 8) / 2
    CARD_H = 24

    summary_cards = [
        ('Total facturé',    'إجمالي الفوترة',    f'{totals["total_due"]:.2f} DH',  NAVY,  SKY),
        ('Total encaissé',   'إجمالي المحصل',     f'{totals["total_paid"]:.2f} DH', GREEN, (220,252,231)),
        ('Total dépenses',   'إجمالي المصاريف',   f'{t_exp:.2f} DH',                RED,   (254,226,226)),
        ('Solde net',        'الرصيد الصافي',      f'{net:.2f} DH',
            GREEN if net >= 0 else RED,
            (220,252,231) if net >= 0 else (254,226,226)),
    ]

    for ci, (lf, la, val, vcol, bg) in enumerate(summary_cards):
        col = ci % 2
        row = ci // 2
        cx = ML + col * (CARD_W + 8)
        cy = y + row * (CARD_H + 6)

        pdf.set_fill_color(*bg)
        pdf.set_draw_color(*SILVER)
        pdf.set_line_width(0.3)
        pdf.rect(cx, cy, CARD_W, CARD_H, style='FD')

        pdf.set_fill_color(*vcol)
        pdf.rect(cx, cy, 4, CARD_H, style='F')

        pdf.set_font('F', '', 7)
        pdf.set_text_color(*SLATE)
        pdf.set_xy(cx + 8, cy + 3)
        pdf.cell(CARD_W - 8, 4, lf, align='L')
        pdf.set_xy(cx + 8, cy + 7)
        pdf.cell(CARD_W - 8, 4, la, align='L')

        pdf.set_font('F', 'B', 16)
        pdf.set_text_color(*vcol)
        pdf.set_xy(cx + 8, cy + 11)
        pdf.cell(CARD_W - 12, 10, val, align='L')

    y += 2 * CARD_H + 6 + 12

    # ══ SECTION LABEL ══════════════════════════════════════════════════════
    pdf.set_fill_color(*NAVY_LT)
    pdf.rect(ML, y, CW, 8, style='F')
    pdf.set_font('F', 'B', 9)
    pdf.set_text_color(*WHITE)
    pdf.set_xy(ML + 4, y + 1.5)
    pdf.cell(CW / 2, 5, 'Détail mensuel', align='L')
    pdf.set_xy(ML + CW / 2, y + 1.5)
    pdf.cell(CW / 2 - 4, 5, 'التفصيل الشهري', align='R')
    y += 8

    # ══ TABLE HEADER ══════════════════════════════════════════════════════
    COL_DEFS = [
        ('Mois / الشهر',     32),
        ('Adhérents / منخرطون', 20),
        ('Facturé / مفوتر',  28),
        ('Encaissé / محصل',  28),
        ('Dépenses / مصاريف',28),
        ('Solde net / صافي', 28),
        ('Impayés / متأخرات',18),
    ]

    TH = 7
    table_top = y
    pdf.set_fill_color(*NAVY)
    pdf.rect(ML, y, CW, TH, style='F')
    pdf.set_font('F', 'B', 6.5)
    pdf.set_text_color(*WHITE)
    cx = ML
    for header, cw in COL_DEFS:
        pdf.set_xy(cx + 1, y + 1.5)
        pdf.cell(cw - 2, 4, header, align='C')
        cx += cw
    y += TH

    # ══ TABLE ROWS ════════════════════════════════════════════════════════
    ROW_H = 8
    annual_due = annual_paid = annual_exp = annual_net = annual_out = 0

    for mi, m in enumerate(months):
        bg = MIST if mi % 2 == 0 else WHITE
        pdf.set_fill_color(*bg)
        pdf.rect(ML, y, CW, ROW_H, style='F')
        pdf.set_draw_color(*SILVER)
        pdf.set_line_width(0.15)
        pdf.line(ML, y + ROW_H, ML + CW, y + ROW_H)

        cx = ML
        row_vals = [
            (f'{MONTHS_FR_RPT[m["month"]]} / {MONTHS_AR_RPT[m["month"]]}', 'L', BLACK, False, 32),
            (str(m['customers_billed']),                                    'C', SLATE, False, 20),
            (f'{m["total_due"]:.2f} DH',                                   'R', BLACK, False, 28),
            (f'{m["total_paid"]:.2f} DH',                                  'R', GREEN, True,  28),
            (f'{m["expenses"]:.2f} DH',  'R', RED if m['expenses'] > 0 else SLATE, False, 28),
            (f'{m["net"]:.2f} DH',       'R', GREEN if m['net'] >= 0 else RED,     True,  28),
            (f'{m["outstanding"]:.2f}',  'R', RED if m['outstanding'] > 0 else SLATE, False, 18),
        ]
        for val, align, color, bold, cw in row_vals:
            pdf.set_font('F', 'B' if bold else '', 7)
            pdf.set_text_color(*color)
            pdf.set_xy(cx + 1, y + 2)
            pdf.cell(cw - 2, ROW_H - 4, val, align=align)
            cx += cw

        annual_due  += m['total_due']
        annual_paid += m['total_paid']
        annual_exp  += m['expenses']
        annual_net  += m['net']
        annual_out  += m['outstanding']
        y += ROW_H

    # ══ TOTALS ROW ════════════════════════════════════════════════════════
    pdf.set_fill_color(*NAVY)
    pdf.rect(ML, y, CW, ROW_H + 1, style='F')
    cx = ML
    totals_row = [
        ('TOTAL / المجموع',    'L', WHITE,         True,  32),
        ('—',                  'C', WHITE,         False, 20),
        (f'{annual_due:.2f} DH',  'R', WHITE,         True,  28),
        (f'{annual_paid:.2f} DH', 'R', (180,240,200), True,  28),
        (f'{annual_exp:.2f} DH',  'R', (255,180,180), False, 28),
        (f'{annual_net:.2f} DH',  'R', (180,240,200) if annual_net>=0 else (255,180,180), True, 28),
        (f'{annual_out:.2f}',     'R', (255,200,150), False, 18),
    ]
    for val, align, color, bold, cw in totals_row:
        pdf.set_font('F', 'B' if bold else '', 7.5)
        pdf.set_text_color(*color)
        pdf.set_xy(cx + 1, y + 2)
        pdf.cell(cw - 2, ROW_H - 1, val, align=align)
        cx += cw

    # ── B&W print-safe grid: a thin border around every table cell ──
    table_bottom = y + ROW_H + 1
    GRID = (90, 90, 90)
    pdf.set_draw_color(*GRID)
    pdf.set_line_width(0.2)
    vx = ML
    pdf.line(vx, table_top, vx, table_bottom)            # left border
    for _, cw in COL_DEFS:
        vx += cw
        pdf.line(vx, table_top, vx, table_bottom)        # column separators + right
    hy = table_top
    pdf.line(ML, hy, ML + CW, hy)                        # top
    hy += TH
    pdf.line(ML, hy, ML + CW, hy)                        # header bottom
    for _ in months:
        hy += ROW_H
        pdf.line(ML, hy, ML + CW, hy)                    # each row bottom
    pdf.line(ML, table_bottom, ML + CW, table_bottom)    # totals bottom

    y += ROW_H + 1 + 10

    # ══ FOOTER ════════════════════════════════════════════════════════════
    pdf.set_fill_color(235, 241, 248)
    pdf.rect(0, 287, 210, 10, style='F')
    pdf.set_font('F', '', 6.5)
    pdf.set_text_color(*SLATE)
    pdf.set_xy(ML, 289)
    pdf.cell(CW, 4,
        f"{ASSOC_AR}   —   {ASSOC_FR}",
        align='C')

    pdf.set_draw_color(*NAVY)
    pdf.set_line_width(0.4)
    pdf.rect(8, 8, 194, 281)

    return bytes(pdf.output())


@reports_bp.route('/api/reports/monthly/<int:year>/<int:month>/pdf', methods=['GET'])
@login_required
def monthly_report_pdf(year, month):
    db = get_db()
    try:
        rows = db.execute('''
            SELECT c.id, c.name, c.meter_number,
                   (r.new_reading - r.old_reading) as consumption,
                   b.amount_due, b.amount_paid, b.status
            FROM bills b
            JOIN customers c ON c.id = b.customer_id
            JOIN readings  r ON r.id = b.reading_id
            WHERE r.year=? AND r.month=? AND c.deleted_at IS NULL
            ORDER BY c.id
        ''', (year, month)).fetchall()
    finally:
        db.close()

    rows = [dict(r) for r in rows]
    summary = {
        'billed':      round(sum(r['amount_due'] for r in rows), 2),
        'collected':   round(sum(r['amount_paid'] for r in rows), 2),
        'outstanding': round(sum(r['amount_due'] - r['amount_paid'] for r in rows), 2),
        'count':       len(rows),
    }
    pdf_bytes = _generate_monthly_pdf(year, month, rows, summary)
    return send_file(
        io.BytesIO(pdf_bytes),
        mimetype='application/pdf',
        as_attachment=False,
        download_name=f'rapport_mensuel_{year}_{month:02d}.pdf',
    )


def _generate_monthly_pdf(year, month, rows, summary):
    import os, sys
    from fpdf import FPDF
    from datetime import date
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    from pdf_fonts import FONT_REG, FONT_BD
    from pdf_common import draw_identity_block

    NAVY    = (30,  58,  95)
    NAVY_LT = (44,  82, 130)
    GREEN   = (21, 128,  61)
    RED     = (185,  28,  28)
    MIST    = (248, 250, 252)
    SILVER  = (203, 213, 225)
    SLATE   = (100, 116, 139)
    BLACK   = (15,  23,  42)
    WHITE   = (255, 255, 255)
    GRID    = (90, 90, 90)

    month_fr  = MONTHS_FR_RPT[month]
    month_ar  = MONTHS_AR_RPT[month]
    today_str = date.today().strftime('%d/%m/%Y')

    pdf = FPDF(orientation='P', unit='mm', format='A4')
    pdf.set_auto_page_break(False)
    pdf.add_page()
    pdf.add_font('F', '',  FONT_REG)
    pdf.add_font('F', 'B', FONT_BD)
    pdf.set_text_shaping(True)

    ML = 12
    CW = 186
    PAGE_BOTTOM = 283

    # ══ HEADER ════════════════════════════════════════════════════════════
    BANNER = 42
    pdf.set_fill_color(*NAVY)
    pdf.rect(0, 0, 210, BANNER, style='F')

    draw_identity_block(pdf, ML, 5, WHITE, (200, 220, 245),
                        logo_mm=30, text_w=95, name_size=11,
                        fr_size=6.5, contact_size=7.5)

    pdf.set_text_color(*WHITE)
    pdf.set_font('F', 'B', 13)
    pdf.set_xy(140, 6)
    pdf.cell(59, 7, 'Rapport Mensuel', align='R')
    pdf.set_font('F', 'B', 12)
    pdf.set_xy(140, 14)
    pdf.cell(59, 6, 'التقرير الشهري', align='R')
    pdf.set_font('F', 'B', 10)
    pdf.set_xy(140, 23)
    pdf.cell(59, 6, f'{month_fr} {year}', align='R')
    pdf.set_font('F', '', 7)
    pdf.set_xy(140, 31)
    pdf.cell(59, 5, f'Généré le {today_str}', align='R')

    y = BANNER + 6

    # ══ SUMMARY BOXES (4, B&W-safe: bordered + bold black) ════════════════
    box_w = (CW - 3 * 4) / 4
    box_h = 20
    cards = [
        (f'{summary["billed"]:.2f} DH',      'Facturé / مفوتر'),
        (f'{summary["collected"]:.2f} DH',   'Encaissé / محصل'),
        (f'{summary["outstanding"]:.2f} DH', 'Impayés / متأخرات'),
        (f'{summary["count"]}',              'Adhérents / منخرطون'),
    ]
    for i, (val, lab) in enumerate(cards):
        cx = ML + i * (box_w + 4)
        pdf.set_fill_color(*WHITE)
        pdf.set_draw_color(*BLACK); pdf.set_line_width(0.4)
        pdf.rect(cx, y, box_w, box_h, style='FD')
        pdf.set_fill_color(*NAVY)
        pdf.rect(cx, y, box_w, 2.5, style='F')
        pdf.set_font('F', 'B', 11)
        pdf.set_text_color(*BLACK)
        pdf.set_xy(cx + 2, y + 5)
        pdf.cell(box_w - 4, 6, val, align='C')
        pdf.set_font('F', '', 6.5)
        pdf.set_text_color(*SLATE)
        pdf.set_xy(cx + 2, y + 12.5)
        pdf.cell(box_w - 4, 4, lab, align='C')
    y += box_h + 8

    # ══ TABLE ═════════════════════════════════════════════════════════════
    COL_DEFS = [
        ('N°', 12), ('Nom / الاسم', 52), ('Compteur', 22),
        ('Conso m³', 22), ('Total DH', 26), ('Payé DH', 24), ('Statut', 28),
    ]
    TH = 8

    def draw_vsep(yy, h):
        pdf.set_draw_color(*GRID); pdf.set_line_width(0.2)
        vx = ML
        pdf.line(vx, yy, vx, yy + h)
        for _, cw in COL_DEFS:
            vx += cw
            pdf.line(vx, yy, vx, yy + h)

    def draw_table_header(yy):
        pdf.set_fill_color(*NAVY)
        pdf.rect(ML, yy, CW, TH, style='F')
        pdf.set_font('F', 'B', 7)
        pdf.set_text_color(*WHITE)
        cx = ML
        for hdr, cw in COL_DEFS:
            pdf.set_xy(cx + 1, yy + 2)
            pdf.cell(cw - 2, 4, hdr, align='C')
            cx += cw
        draw_vsep(yy, TH)
        pdf.set_draw_color(*GRID); pdf.set_line_width(0.2)
        pdf.line(ML, yy + TH, ML + CW, yy + TH)
        return yy + TH

    y = draw_table_header(y)

    ROW_H = 8
    STATUS_LABEL = {
        'paid':    'PAYÉ / مدفوع',
        'partial': 'PARTIEL / جزئي',
        'unpaid':  'IMPAYÉ / غير مدفوع',
    }
    if not rows:
        pdf.set_font('F', '', 9); pdf.set_text_color(*SLATE)
        pdf.set_xy(ML, y + 6)
        pdf.cell(CW, 6, 'Aucune facture pour ce mois / لا توجد فواتير لهذا الشهر', align='C')
    for ri, r in enumerate(rows):
        if y + ROW_H > PAGE_BOTTOM:
            pdf.add_page()
            y = 14
            y = draw_table_header(y)
        bg = MIST if ri % 2 == 0 else WHITE
        pdf.set_fill_color(*bg)
        pdf.rect(ML, y, CW, ROW_H, style='F')
        cons = max(0.0, r['consumption'] or 0)
        cells = [
            (f'{r["id"]:03d}',            'C', BLACK, False, 12, 7),
            (str(r['name']),             'L', BLACK, True,  52, 7),
            (str(r['meter_number']),     'C', BLACK, False, 22, 7),
            (f'{cons:.1f}',              'C', BLACK, False, 22, 7),
            (f'{r["amount_due"]:.2f}',   'R', BLACK, True,  26, 7),
            (f'{r["amount_paid"]:.2f}',  'R', GREEN, False, 24, 7),
            (STATUS_LABEL.get(r['status'], r['status']), 'C', BLACK, True, 28, 6),
        ]
        cx = ML
        for val, align, color, bold, cw, fs in cells:
            pdf.set_font('F', 'B' if bold else '', fs)
            pdf.set_text_color(*color)
            pdf.set_xy(cx + 1, y + 2)
            pdf.cell(cw - 2, ROW_H - 4, val, align=align)
            cx += cw
        draw_vsep(y, ROW_H)
        pdf.set_draw_color(*GRID); pdf.set_line_width(0.2)
        pdf.line(ML, y + ROW_H, ML + CW, y + ROW_H)
        y += ROW_H

    # ══ TOTALS ROW ════════════════════════════════════════════════════════
    if rows:
        if y + ROW_H + 1 > PAGE_BOTTOM:
            pdf.add_page(); y = 14; y = draw_table_header(y)
        pdf.set_fill_color(*NAVY)
        pdf.rect(ML, y, CW, ROW_H + 1, style='F')
        cells_t = [
            ('TOTAL', 'C', WHITE, True, 12),
            ('المجموع / Total', 'L', WHITE, True, 52),
            ('', 'C', WHITE, False, 22),
            ('', 'C', WHITE, False, 22),
            (f'{summary["billed"]:.2f}', 'R', WHITE, True, 26),
            (f'{summary["collected"]:.2f}', 'R', WHITE, True, 24),
            ('', 'C', WHITE, False, 28),
        ]
        cx = ML
        for val, align, color, bold, cw in cells_t:
            pdf.set_font('F', 'B' if bold else '', 7.5)
            pdf.set_text_color(*color)
            pdf.set_xy(cx + 1, y + 2)
            pdf.cell(cw - 2, ROW_H - 1, val, align=align)
            cx += cw
        draw_vsep(y, ROW_H + 1)

    return bytes(pdf.output())


@reports_bp.route('/api/reports/unpaid/<int:year>/<int:month>/pdf', methods=['GET'])
@login_required
def unpaid_report_pdf(year, month):
    db = get_db()
    try:
        rows = db.execute('''
            SELECT c.id, c.name, c.meter_number,
                   b.amount_due, b.amount_paid,
                   (b.amount_due - b.amount_paid) as outstanding,
                   b.status, r.billing_round, r.due_date
            FROM bills b
            JOIN customers c ON c.id = b.customer_id
            JOIN readings  r ON r.id = b.reading_id
            WHERE r.year=? AND r.month=? AND b.status != 'paid' AND c.deleted_at IS NULL
            ORDER BY outstanding DESC, c.id
        ''', (year, month)).fetchall()
    finally:
        db.close()

    rows = [dict(r) for r in rows]
    pdf_bytes = _generate_unpaid_pdf(year, month, rows)
    return send_file(
        io.BytesIO(pdf_bytes),
        mimetype='application/pdf',
        as_attachment=False,
        download_name=f'impayes_{year}_{month:02d}.pdf',
    )


def _generate_unpaid_pdf(year, month, rows):
    import os, sys
    from fpdf import FPDF
    from datetime import date
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    from pdf_fonts import FONT_REG, FONT_BD
    from pdf_common import draw_identity_block

    NAVY    = (30,  58,  95)
    NAVY_LT = (44,  82, 130)
    RED     = (185,  28,  28)
    RED_BG  = (254, 226, 226)
    AMBER   = (146,  64,  14)
    AMBER_BG= (254, 243, 199)
    MIST    = (248, 250, 252)
    SILVER  = (203, 213, 225)
    SLATE   = (100, 116, 139)
    BLACK   = (15,  23,  42)
    WHITE   = (255, 255, 255)

    month_fr = MONTHS_FR_RPT[month]
    month_ar = MONTHS_AR_RPT[month]
    today_str = date.today().strftime('%d/%m/%Y')

    total_due  = sum(r['amount_due'] for r in rows)
    total_paid = sum(r['amount_paid'] for r in rows)
    total_out  = sum(r['outstanding'] for r in rows)

    pdf = FPDF(orientation='P', unit='mm', format='A4')
    pdf.set_auto_page_break(False)
    pdf.add_page()
    pdf.add_font('F', '',  FONT_REG)
    pdf.add_font('F', 'B', FONT_BD)
    pdf.set_text_shaping(True)

    ML = 12
    CW = 186
    PAGE_BOTTOM = 283   # 297 - 14mm bottom margin

    # ══ HEADER ════════════════════════════════════════════════════════════
    BANNER = 42
    pdf.set_fill_color(*NAVY)
    pdf.rect(0, 0, 210, BANNER, style='F')
    pdf.set_fill_color(185, 28, 28)
    pdf.rect(0, BANNER - 3, 210, 3, style='F')

    # Logo + association name (AR/FR) + contact, top-left
    draw_identity_block(pdf, ML, 5, WHITE, (200, 220, 245),
                        logo_mm=30, text_w=95, name_size=11,
                        fr_size=6.5, contact_size=7.5)

    # Report title — right
    pdf.set_text_color(*WHITE)
    pdf.set_font('F', 'B', 13)
    pdf.set_xy(145, 6)
    pdf.cell(59, 7, 'Liste des Impayés', align='R')
    pdf.set_font('F', '', 11)
    pdf.set_xy(145, 14)
    pdf.cell(59, 6, 'قائمة المتأخرات', align='R')
    pdf.set_font('F', 'B', 10)
    pdf.set_xy(145, 23)
    pdf.cell(59, 6, f'{month_fr} {year}', align='R')
    pdf.set_font('F', '', 7)
    pdf.set_xy(145, 31)
    pdf.cell(59, 5, f'Généré le {today_str}', align='R')

    y = BANNER + 6

    # ══ SUMMARY STRIP (B&W-safe: bordered, bold black text, no color fill) ═
    pdf.set_fill_color(*WHITE)
    pdf.rect(ML, y, CW, 16, style='F')
    pdf.set_draw_color(*BLACK)
    pdf.set_line_width(0.4)
    pdf.rect(ML, y, CW, 16)

    third = CW / 3
    items = [
        (f'{len(rows)} adhérent(s)', 'عدد المتأخرين / Impayés'),
        (f'{total_out:.2f} DH',    'إجمالي المتأخرات / Reste dû'),
        (f'{total_due:.2f} DH',    'إجمالي المفوتر / Facturé'),
    ]
    for i, (v, la) in enumerate(items):
        cx = ML + i * third
        if i > 0:
            pdf.set_draw_color(90, 90, 90); pdf.set_line_width(0.3)
            pdf.line(cx, y, cx, y + 16)
        pdf.set_font('F', 'B', 13)
        pdf.set_text_color(*BLACK)
        pdf.set_xy(cx + 4, y + 2)
        pdf.cell(third - 8, 7, v, align='C')
        pdf.set_font('F', '', 7)
        pdf.set_text_color(*SLATE)
        pdf.set_xy(cx + 4, y + 10)
        pdf.cell(third - 8, 4.5, la, align='C')

    y += 22

    # ══ TABLE HEADER ══════════════════════════════════════════════════════
    COL_DEFS = [
        ('N°', 10), ('Nom / الاسم', 50), ('Compteur', 22),
        ('Facturé DH', 26), ('Payé DH', 24), ('Reste DH', 26), ('Statut', 28),
    ]
    TH = 8
    GRID = (90, 90, 90)

    def draw_vsep(yy, h):
        """Vertical cell borders across the whole table width (B&W-safe grid)."""
        pdf.set_draw_color(*GRID); pdf.set_line_width(0.2)
        vx = ML
        pdf.line(vx, yy, vx, yy + h)
        for _, cw in COL_DEFS:
            vx += cw
            pdf.line(vx, yy, vx, yy + h)

    def draw_table_header(yy):
        pdf.set_fill_color(*NAVY)
        pdf.rect(ML, yy, CW, TH, style='F')
        pdf.set_font('F', 'B', 7)
        pdf.set_text_color(*WHITE)
        cx = ML
        for hdr, cw in COL_DEFS:
            pdf.set_xy(cx + 1, yy + 2)
            pdf.cell(cw - 2, 4, hdr, align='C')
            cx += cw
        draw_vsep(yy, TH)
        pdf.set_draw_color(*GRID); pdf.set_line_width(0.2)
        pdf.line(ML, yy + TH, ML + CW, yy + TH)
        return yy + TH

    y = draw_table_header(y)

    # ══ TABLE ROWS ════════════════════════════════════════════════════════
    ROW_H = 8
    for ri, r in enumerate(rows):
        # Manual pagination: start a new page (with repeated header) before
        # the row would cross the bottom margin.
        if y + ROW_H > PAGE_BOTTOM:
            pdf.add_page()
            y = 14
            y = draw_table_header(y)
        bg = MIST if ri % 2 == 0 else WHITE
        pdf.set_fill_color(*bg)
        pdf.rect(ML, y, CW, ROW_H, style='F')

        # Status as a clear bold TEXT label (readable without colour)
        status_label = ('PARTIEL / جزئي' if r['status'] == 'partial'
                        else 'IMPAYÉ / غير مدفوع')

        cells = [
            (f'{r["id"]:03d}',                'C', BLACK, False, 10, 7),
            (str(r['name']),                  'L', BLACK, True,  50, 7),
            (str(r['meter_number']),          'C', BLACK, False, 22, 7),
            (f'{r["amount_due"]:.2f}',        'R', BLACK, False, 26, 7),
            (f'{r["amount_paid"]:.2f}',       'R', BLACK, False, 24, 7),
            (f'{r["outstanding"]:.2f}',       'R', BLACK, True,  26, 7),
            (status_label,                    'C', BLACK, True,  28, 6),
        ]
        cx = ML
        for val, align, color, bold, cw, fs in cells:
            pdf.set_font('F', 'B' if bold else '', fs)
            pdf.set_text_color(*color)
            pdf.set_xy(cx + 1, y + 2)
            pdf.cell(cw - 2, ROW_H - 4, val, align=align)
            cx += cw
        # cell borders (B&W-safe grid)
        draw_vsep(y, ROW_H)
        pdf.set_draw_color(*GRID); pdf.set_line_width(0.2)
        pdf.line(ML, y + ROW_H, ML + CW, y + ROW_H)
        y += ROW_H

    # ══ TOTALS ROW ════════════════════════════════════════════════════════
    if y + ROW_H + 1 > PAGE_BOTTOM:
        pdf.add_page()
        y = 14
        y = draw_table_header(y)
    pdf.set_fill_color(*NAVY)
    pdf.rect(ML, y, CW, ROW_H + 1, style='F')
    cells_t = [
        ('TOTAL', 'C', WHITE, True, 10),
        ('المجموع / Total', 'L', WHITE, True, 50),
        ('', 'C', WHITE, False, 22),
        (f'{total_due:.2f}', 'R', WHITE, True, 26),
        (f'{total_paid:.2f}', 'R', WHITE, True, 24),
        (f'{total_out:.2f}', 'R', WHITE, True, 26),
        ('', 'C', WHITE, False, 28),
    ]
    cx = ML
    for val, align, color, bold, cw in cells_t:
        pdf.set_font('F', 'B' if bold else '', 7.5)
        pdf.set_text_color(*color)
        pdf.set_xy(cx + 1, y + 2)
        pdf.cell(cw - 2, ROW_H - 1, val, align=align)
        cx += cw
    draw_vsep(y, ROW_H + 1)

    return bytes(pdf.output())
