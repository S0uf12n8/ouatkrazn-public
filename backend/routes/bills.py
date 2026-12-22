from flask import Blueprint, request, jsonify, session, send_file
from database import get_db
import io

bills_bp = Blueprint('bills', __name__)

MONTHS_AR = ['','يناير','فبراير','مارس','أبريل','ماي','يونيو',
             'يوليوز','غشت','شتنبر','أكتوبر','نونبر','دجنبر']
MONTHS_FR = ['','Janvier','Février','Mars','Avril','Mai','Juin',
             'Juillet','Août','Septembre','Octobre','Novembre','Décembre']

# ── Avis de paiement palette — GRAYSCALE ONLY (no hue anywhere) ───────────────
# Hard constraint: the Avis must render in black / white / gray shades only.
# Every value below is neutral (R==G==B). The logo is the sole exception — it
# keeps its own colours; nothing else on the page introduces any colour.
NAVY      = (26,  26,  26)    # dark header / total box / dark bars   #1a1a1a
NAVY_LT   = (51,  51,  51)    # month title bars (2-mois slip)        #333333
ORANGE    = (0,   0,   0)     # was accent — now plain black
SKY       = (255, 255, 255)
MIST      = (245, 245, 245)   # very light gray block bg              #f5f5f5
GRAYBG    = (237, 237, 237)   # customer strip bg                     #ededed
SILVER    = (204, 204, 204)   # all borders / dividers                #cccccc
SLATE     = (90,  90,  90)    # secondary text (neutral gray)         #5a5a5a
BLACK     = (0,   0,   0)     # all primary text
WHITE     = (255, 255, 255)
RULE      = (110, 110, 110)   # reference's blue accent rules -> gray  #6e6e6e
MUTED     = (120, 120, 120)   # reference's blue "DHs"/units -> gray   #787878
# Status is differentiated by WORDING only — identical black-on-white box.
GREEN     = (0, 0, 0);  GREEN_BG = (255, 255, 255)
RED       = (0, 0, 0);  RED_BG   = (255, 255, 255)
AMBER     = (0, 0, 0);  AMBER_BG = (255, 255, 255)

# Total box style: True = solid black box + white text; False = white box with
# black border + black text. Both are grayscale — pick whichever reads cleaner.
TOTAL_BOX_DARK = True


def _parse_ids(raw):
    """'3,7,12' -> [3, 7, 12]; None on missing/invalid input (max 300 ids)."""
    if not raw:
        return None
    try:
        ids = [int(x) for x in raw.split(',') if x.strip()]
    except ValueError:
        return None
    return ids[:300] or None


def _logo_h(pdf, x, y, h_mm):
    """Draw the logo fitted to a fixed HEIGHT (width auto). Returns True/False,
    never raises (caller keeps the rest of the header regardless)."""
    import os
    from pdf_common import LOGO_PATH
    if not os.path.exists(LOGO_PATH):
        return False
    try:
        pdf.image(LOGO_PATH, x, y, h=h_mm)
        return True
    except Exception:
        return False


def _due30(bill):
    """À payer avant = bill (issue) date + 30 days. Falls back to stored due_date."""
    from datetime import date, timedelta
    iss = bill.get('issue_date')
    try:
        return (date.fromisoformat(str(iss)) + timedelta(days=30)).isoformat()
    except Exception:
        return bill.get('due_date') or '—'


def login_required(f):
    from functools import wraps
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user_id' not in session:
            return jsonify({'error': 'غير مصرح / Non autorisé'}), 401
        return f(*args, **kwargs)
    return decorated


@bills_bp.route('/api/bills', methods=['GET'])
@login_required
def list_bills():
    year = request.args.get('year', type=int)
    month = request.args.get('month', type=int)
    status = request.args.get('status', '')
    customer_id = request.args.get('customer_id', type=int)
    q = request.args.get('q', '').strip()
    db = get_db()
    try:
        sql = '''
            SELECT b.*, c.name as customer_name, c.meter_number,
                   r.year, r.month, r.old_reading, r.new_reading,
                   r.billing_round, r.issue_date, r.due_date,
                   (r.new_reading - r.old_reading) as consumption
            FROM bills b
            JOIN customers c ON c.id = b.customer_id
            JOIN readings r ON r.id = b.reading_id
            WHERE c.deleted_at IS NULL
        '''
        params = []
        if year:
            sql += ' AND r.year=?'; params.append(year)
        if month:
            sql += ' AND r.month=?'; params.append(month)
        if status:
            sql += ' AND b.status=?'; params.append(status)
        if customer_id:
            sql += ' AND b.customer_id=?'; params.append(customer_id)
        if q:
            sql += ' AND (c.name LIKE ? OR c.meter_number LIKE ?)'
            params += [f'%{q}%', f'%{q}%']
        sql += ' ORDER BY r.year DESC, r.month DESC, c.id'
        rows = db.execute(sql, params).fetchall()
        return jsonify([dict(r) for r in rows])
    finally:
        db.close()


@bills_bp.route('/api/bills/<int:bid>', methods=['GET'])
@login_required
def get_bill(bid):
    db = get_db()
    try:
        row = db.execute(
            '''SELECT b.*, c.name as customer_name, c.meter_number, c.address,
                      r.year, r.month, r.old_reading, r.new_reading,
                      r.billing_round, r.issue_date, r.due_date,
                      (r.new_reading - r.old_reading) as consumption,
                      t.price_per_m3, t.maintenance_fee
               FROM bills b
               JOIN customers c ON c.id=b.customer_id
               JOIN readings r ON r.id=b.reading_id
               JOIN tariffs t ON t.id=r.tariff_id
               WHERE b.id=? AND c.deleted_at IS NULL''', (bid,)
        ).fetchone()
        if not row:
            return jsonify({'error': 'الفاتورة غير موجودة / Facture introuvable'}), 404
        return jsonify(dict(row))
    finally:
        db.close()


@bills_bp.route('/api/bills/batch-pdf', methods=['GET'])
@bills_bp.route('/api/bills/print-all', methods=['GET'])
@login_required
def batch_pdf():
    """Print every bill for a billing round as one PDF — 3 slips per A4 page.

    Filter by year+month, or by round, or by an explicit selection
    (?ids=1,2,3 — used by "Imprimer la sélection").
    """
    year  = request.args.get('year',  type=int)
    month = request.args.get('month', type=int)
    rnd   = request.args.get('round', type=int)
    ids   = _parse_ids(request.args.get('ids'))
    if not ids and not rnd and (not year or not month):
        return jsonify({'error': 'اختر فاتورة واحدة على الأقل / Sélectionnez au moins une facture'}), 400
    db = get_db()
    try:
        sql = '''
            SELECT b.id, b.customer_id, b.water_charge, b.maintenance,
                   b.installments, b.late_fees, b.amount_due, b.amount_paid,
                   b.status,
                   c.name as customer_name, c.meter_number,
                   r.year, r.month, r.old_reading, r.new_reading,
                   r.billing_round, r.issue_date, r.due_date,
                   (r.new_reading - r.old_reading) as consumption,
                   t.price_per_m3, t.maintenance_fee,
                   (SELECT MAX(p.paid_at) FROM payments p WHERE p.bill_id=b.id) as last_paid_at
            FROM bills b
            JOIN customers c ON c.id = b.customer_id
            JOIN readings  r ON r.id = b.reading_id
            JOIN tariffs   t ON t.id = r.tariff_id
            WHERE c.deleted_at IS NULL
        '''
        params = []
        if year:
            sql += ' AND r.year=?';  params.append(year)
        if month:
            sql += ' AND r.month=?'; params.append(month)
        if rnd:
            sql += ' AND r.billing_round=?'; params.append(rnd)
        if ids:
            sql += f" AND b.id IN ({','.join('?' * len(ids))})"; params.extend(ids)
        sql += ' ORDER BY b.customer_id'
        rows = db.execute(sql, params).fetchall()
    finally:
        db.close()
    if not rows:
        return jsonify({'error': 'Aucune facture pour cette période'}), 404
    bills_list = [dict(r) for r in rows]
    pdf_bytes = _generate_batch_pdf(bills_list)
    tag = "selection" if ids else (f"round{rnd}" if rnd else f"{year}_{month:02d}")
    filename = f"factures_{tag}.pdf"
    return send_file(
        io.BytesIO(pdf_bytes), mimetype='application/pdf',
        as_attachment=False, download_name=filename,
    )


@bills_bp.route('/api/bills/<int:bid>/pdf', methods=['GET'])
@login_required
def bill_pdf(bid):
    db = get_db()
    try:
        bill = db.execute(
            '''SELECT b.*, c.name as customer_name, c.meter_number, c.address,
                      r.year, r.month, r.old_reading, r.new_reading,
                      r.billing_round, r.issue_date, r.due_date,
                      (r.new_reading - r.old_reading) as consumption,
                      t.price_per_m3, t.maintenance_fee,
                      (SELECT MAX(p.paid_at) FROM payments p WHERE p.bill_id=b.id) as last_paid_at
               FROM bills b
               JOIN customers c ON c.id=b.customer_id
               JOIN readings r ON r.id=b.reading_id
               JOIN tariffs t ON t.id=r.tariff_id
               WHERE b.id=? AND c.deleted_at IS NULL''', (bid,)
        ).fetchone()
        if not bill:
            return jsonify({'error': 'الفاتورة غير موجودة / Facture introuvable'}), 404
        bill = dict(bill)
    finally:
        db.close()

    pdf_bytes = _generate_bill_pdf(bill)
    filename = f"facture_{bill['billing_round']:03d}_{bill['customer_id']:03d}.pdf"
    return send_file(
        io.BytesIO(pdf_bytes),
        mimetype='application/pdf',
        as_attachment=False,
        download_name=filename,
    )


# ── PRINT VIEW: two consecutive months on ONE document ───────────────────────
# READ-ONLY. Reads the two existing monthly bills as-is and renders them on a
# single slip. It NEVER creates, merges or recalculates a bill — monthly billing
# stays one independent bill per customer per month.

def _next_period(year, month):
    """The month immediately after (year, month), rolling over December→January."""
    return (year + 1, 1) if month == 12 else (year, month + 1)


_PERIOD_BILL_SQL = '''
    SELECT b.*, c.name as customer_name, c.meter_number, c.address,
           r.year, r.month, r.old_reading, r.new_reading,
           r.billing_round, r.issue_date, r.due_date,
           (r.new_reading - r.old_reading) as consumption,
           t.price_per_m3, t.maintenance_fee,
           (SELECT MAX(p.paid_at) FROM payments p WHERE p.bill_id=b.id) as last_paid_at
    FROM bills b
    JOIN customers c ON c.id = b.customer_id
    JOIN readings  r ON r.id = b.reading_id
    JOIN tariffs   t ON t.id = r.tariff_id
    WHERE c.deleted_at IS NULL
'''


def _fetch_period_bill(db, customer_id, year, month):
    """The single existing bill for one customer in one month, or None."""
    row = db.execute(
        _PERIOD_BILL_SQL + ' AND b.customer_id=? AND r.year=? AND r.month=?',
        (customer_id, year, month)
    ).fetchone()
    return dict(row) if row else None


def _fetch_period_bills_all(db, year, month):
    """Every existing bill for one month, keyed by customer_id."""
    rows = db.execute(
        _PERIOD_BILL_SQL + ' AND r.year=? AND r.month=? ORDER BY b.customer_id',
        (year, month)
    ).fetchall()
    return {r['customer_id']: dict(r) for r in rows}


@bills_bp.route('/api/bills/print-double/<int:customer_id>', methods=['GET'])
@login_required
def bill_print_double(customer_id):
    """One customer · two consecutive months on one Avis (read-only)."""
    year = request.args.get('year', type=int)
    start_month = request.args.get('start_month', type=int)
    if not year or not start_month or start_month < 1 or start_month > 12:
        return jsonify({'error': 'year et start_month (1–12) requis / السنة والشهر مطلوبان'}), 400

    y2, m2 = _next_period(year, start_month)
    db = get_db()
    try:
        b1 = _fetch_period_bill(db, customer_id, year, start_month)
        b2 = _fetch_period_bill(db, customer_id, y2, m2)
    finally:
        db.close()

    if not b1 or not b2:
        missing = []
        if not b1:
            missing.append(f'{MONTHS_FR[start_month]} {year}')
        if not b2:
            missing.append(f'{MONTHS_FR[m2]} {y2}')
        return jsonify({'error':
            'Les deux mois doivent être facturés individuellement d\'abord — manquant: '
            + ', '.join(missing)
            + ' / يجب فوترة الشهرين أولاً قبل الطبع'}), 404

    pdf_bytes = _generate_double_pdf([(b1, b2)])
    filename = f"avis_2mois_{customer_id:03d}_{year}_{start_month:02d}.pdf"
    return send_file(io.BytesIO(pdf_bytes), mimetype='application/pdf',
                     as_attachment=False, download_name=filename)


@bills_bp.route('/api/bills/print-double-all', methods=['GET'])
@login_required
def bills_print_double_all():
    """All customers billed in BOTH months · two months per slip · 3 slips/page."""
    year = request.args.get('year', type=int)
    start_month = request.args.get('start_month', type=int)
    if not year or not start_month or start_month < 1 or start_month > 12:
        return jsonify({'error': 'year et start_month (1–12) requis / السنة والشهر مطلوبان'}), 400

    y2, m2 = _next_period(year, start_month)
    db = get_db()
    try:
        d1 = _fetch_period_bills_all(db, year, start_month)
        d2 = _fetch_period_bills_all(db, y2, m2)
    finally:
        db.close()

    # Only customers that already have BOTH months billed (no merging, no gaps).
    pairs = [(d1[cid], d2[cid]) for cid in sorted(d1) if cid in d2]
    if not pairs:
        return jsonify({'error':
            f'Aucun client facturé sur {MONTHS_FR[start_month]} {year} ET {MONTHS_FR[m2]} {y2}'
            + ' / لا يوجد منخرط مفوتر في الشهرين معاً'}), 404

    pdf_bytes = _generate_double_pdf(pairs)
    filename = f"avis_2mois_tous_{year}_{start_month:02d}.pdf"
    return send_file(io.BytesIO(pdf_bytes), mimetype='application/pdf',
                     as_attachment=False, download_name=filename)


def _draw_avis_slip(pdf, bill, sx, sy, SW, SH, *,
                    mois_fr=None, mois_ar=None, consumption_override=None,
                    note_line=None, receipt=None):
    """
    One 'Avis de paiement' slip modelled on the association's reference bill:
    an airy, rule-based ticket (no dark header). Structure top→bottom —
    header (LA FACTURE N° + الفاتورة + association name + logo) · member-name
    band · info row (adhérent / compteur / tour / date) · readings + cost grid
    on the left with a bordered TOTAL box on the right · payment status · footer.
    GRAYSCALE ONLY: the reference's blue accents render as gray rules; the logo
    is the sole colour. Used by the single Avis and the 3-per-page batch.

    The keyword-only params let a MERGED (2-month) bill reuse this exact template
    without changing single-bill output: `mois_fr`/`mois_ar` override the month
    sub-line with a range label, `consumption_override` shows the summed
    consumption instead of (new-old), and `note_line` adds one centred line above
    the status row (e.g. how much was already paid). All default None → unchanged.

    `receipt` ({'id', 'amount', 'paid_at'}) turns the slip into a payment receipt
    (reçu): same layout, but titled REÇU, showing the amount paid and its date,
    with a cashier signature line next to the status.
    """
    from pdf_common import ASSOC_AR, ASSOC_FR, CONTACT_TEL, CONTACT_EMAIL

    month_fr = mois_fr if mois_fr is not None else f'{MONTHS_FR[bill["month"]].upper()} {bill["year"]}'
    month_ar = mois_ar if mois_ar is not None else f'{MONTHS_AR[bill["month"]]} {bill["year"]}'
    consumption = (consumption_override if consumption_override is not None
                   else max(0.0, round(bill['new_reading'] - bill['old_reading'], 2)))
    penalty = (bill.get('late_fees', 0) or 0) + (bill.get('penalty_amount', 0) or 0)
    due = _due30(bill)

    PAD = 6
    L = sx + PAD
    R = sx + SW - PAD
    W = R - L

    def rule(x1, y1, x2, col=RULE, lw=0.4):
        pdf.set_draw_color(*col); pdf.set_line_width(lw); pdf.line(x1, y1, x2, y1)

    def vtick(x, y1, y2, col=RULE, lw=0.4):
        pdf.set_draw_color(*col); pdf.set_line_width(lw); pdf.line(x, y1, x, y2)

    # ── OUTER BORDER (clear printed edge around the whole document) ───────
    pdf.set_draw_color(*BLACK); pdf.set_line_width(0.6)
    pdf.rect(sx, sy, SW, SH)

    # ── HEADER ───────────────────────────────────────────────────────────
    # Left: big "LA FACTURE N° <id>" then the Arabic title right after it.
    pdf.set_font('F', 'B', 17); pdf.set_text_color(*BLACK)
    fac = f'REÇU N° {receipt["id"]:04d}' if receipt else f'LA FACTURE N° {bill["id"]}'
    title_ar = 'وصل الأداء' if receipt else 'الفاتورة'
    facw = pdf.get_string_width(fac)
    pdf.set_xy(L, sy + 2.5); pdf.cell(facw + 2, 8, fac, align='L')
    pdf.set_xy(L + facw + 5, sy + 2.5); pdf.cell(40, 8, title_ar, align='L')
    # month sub-line (FR left · AR right, within the left block)
    pdf.set_font('F', '', 7); pdf.set_text_color(*SLATE)
    pdf.set_xy(L, sy + 11.5); pdf.cell(facw + 55, 4, f'MOIS {month_fr}', align='L')
    pdf.set_xy(L, sy + 11.5); pdf.cell(facw + 55, 4, f'شهر {month_ar}', align='R')

    # Right: association name (AR over FR) with the logo in the corner.
    logo_h = 12; logo_w = logo_h * 1.5
    _logo_h(pdf, R - logo_w, sy + 1.5, logo_h)
    ax = sx + SW * 0.52
    aw = (R - logo_w - 2) - ax
    pdf.set_font('F', 'B', 6.5); pdf.set_text_color(*BLACK)
    pdf.set_xy(ax, sy + 3); pdf.cell(aw, 4, ASSOC_AR, align='R')
    fr_size = 4.6
    while fr_size > 3.4:
        pdf.set_font('F', '', fr_size)
        if pdf.get_string_width(ASSOC_FR.upper()) <= aw:
            break
        fr_size -= 0.2
    pdf.set_text_color(*SLATE)
    pdf.set_xy(ax, sy + 8); pdf.cell(aw, 3.4, ASSOC_FR.upper(), align='R')

    # ── MEMBER-NAME BAND (enlarged: name as prominent as the header title) ─
    ny = sy + 19
    pdf.set_font('F', '', 9); pdf.set_text_color(*SLATE)
    pdf.set_xy(L, ny + 1.5); pdf.cell(W, 7, 'LE NOM', align='L')
    pdf.set_xy(L, ny + 1.5); pdf.cell(W, 7, 'اسم المنخرط', align='R')
    pdf.set_font('F', 'B', 15); pdf.set_text_color(*BLACK)
    pdf.set_xy(L, ny); pdf.cell(W, 9, str(bill['customer_name']), align='C')
    rule(L, ny + 10, R)

    # ── INFO ROW (4 cells: Adhérent · Compteur · Tour · Date) ────────────
    iy = ny + 11.5
    ih = 8
    cells = [
        ('N° ADHÉRENT', 'رقم المنخرط', f'{bill["customer_id"]:03d}'),
        ('COMPTEUR',    'رقم العداد',  str(bill['meter_number'])),
        ('TOUR',        'الجولة',      f'{bill["billing_round"]:03d}'),
        ('DATE',        'التاريخ',     receipt['paid_at'] if receipt else str(bill.get('issue_date', '—'))),
    ]
    cw4 = W / 4
    for ci, (fr, ar, val) in enumerate(cells):
        cx = L + ci * cw4
        if ci > 0:
            vtick(cx, iy + 1, iy + ih - 1, RULE, 0.3)
        pdf.set_font('F', '', 6.3); pdf.set_text_color(*SLATE)
        lw_ = pdf.get_string_width(fr + '  ')
        pdf.set_xy(cx + 2, iy + 1.6); pdf.cell(cw4 - 4, 4.5, fr, align='L')
        pdf.set_font('F', 'B', 7.5); pdf.set_text_color(*BLACK)
        pdf.set_xy(cx + 2 + lw_, iy + 1.6); pdf.cell(cw4 - 4 - lw_, 4.5, val, align='L')
        pdf.set_font('F', '', 6.3); pdf.set_text_color(*SLATE)
        pdf.set_xy(cx + 2, iy + 1.6); pdf.cell(cw4 - 4, 4.5, ar, align='R')
    rule(L, iy + ih + 1, R)

    # ── MAIN AREA: left readings/cost grid + right TOTAL box ─────────────
    my = iy + ih + 4
    # Reserve the bottom band for status + footer; add a row when a note is shown.
    bottom_reserve = 16 if note_line else 12
    mh = (sy + SH) - my - bottom_reserve
    gridW = W * 0.62
    gap = 5
    boxX = L + gridW + gap
    boxW = R - boxX

    def stat_cell(cx, cwid, cy, fr, ar, val, vcol, vsize):
        pdf.set_font('F', '', 6.3); pdf.set_text_color(*SLATE)
        pdf.set_xy(cx, cy); pdf.cell(cwid, 4, fr, align='L')
        pdf.set_xy(cx, cy); pdf.cell(cwid, 4, ar, align='R')
        pdf.set_font('F', 'B', vsize); pdf.set_text_color(*vcol)
        pdf.set_xy(cx, cy + 3.8); pdf.cell(cwid, 7, val, align='C')

    col3 = gridW / 3
    rowH = mh / 2
    # Row A — readings
    reads = [
        ('ANCIEN', 'القديم',      f'{bill["old_reading"]:.1f}',  SLATE, 15),
        ('NOUVEAU', 'الجديد',     f'{bill["new_reading"]:.1f}',  BLACK, 15),
        ('CONSOMMATION', 'الاستهلاك', f'{consumption:.1f} m³',   BLACK, 15),
    ]
    for ci, (fr, ar, val, vc, vs) in enumerate(reads):
        cx = L + ci * col3
        if ci > 0:
            vtick(cx, my + 2, my + rowH - 3, RULE, 0.3)
        stat_cell(cx + 2, col3 - 4, my + 3, fr, ar, val, vc, vs)
    rule(L, my + rowH, L + gridW, SILVER, 0.3)
    # Row B — cost breakdown
    costs = [
        ('MONTANT',     'المبلغ',   f'{bill["water_charge"]:.2f} DH'),
        ('MAINTENANCE', 'الصيانة',  f'{bill["maintenance"]:.2f} DH'),
        ('PÉNALITÉ',    'المخالفة', f'{penalty:.2f} DH'),
    ]
    for ci, (fr, ar, val) in enumerate(costs):
        cx = L + ci * col3
        if ci > 0:
            vtick(cx, my + rowH + 2, my + mh - 3, RULE, 0.3)
        stat_cell(cx + 2, col3 - 4, my + rowH + 3, fr, ar, val, BLACK, 12.5)

    # TOTAL box (bordered) on the right
    pdf.set_draw_color(*RULE); pdf.set_line_width(0.5)
    pdf.rect(boxX, my, boxW, mh, style='D')
    pdf.set_font('F', 'B', 7.5); pdf.set_text_color(*BLACK)
    pdf.set_xy(boxX + 3, my + 2.5); pdf.cell(boxW - 6, 5, 'MONTANT PAYÉ' if receipt else 'TOTAL A PAYER', align='L')
    pdf.set_font('F', 'B', 9)
    pdf.set_xy(boxX + 3, my + 2.5); pdf.cell(boxW - 6, 5, 'المبلغ المؤدى' if receipt else 'الواجب أداؤه', align='R')
    num = f'{(receipt["amount"] if receipt else bill["amount_due"]):.2f}'
    pdf.set_font('F', 'B', 22); numw = pdf.get_string_width(num)
    pdf.set_font('F', 'B', 12); unitw = pdf.get_string_width(' DHs')
    startx = boxX + (boxW - (numw + unitw)) / 2
    pdf.set_font('F', 'B', 22); pdf.set_text_color(*BLACK)
    pdf.set_xy(startx, my + mh / 2 - 6); pdf.cell(numw, 10, num, align='L')
    pdf.set_font('F', 'B', 12); pdf.set_text_color(*MUTED)
    pdf.set_xy(startx + numw, my + mh / 2 - 2.5); pdf.cell(unitw, 6, ' DHs', align='L')
    pdf.set_font('F', '', 6); pdf.set_text_color(*SLATE)
    pdf.set_xy(boxX + 3, my + mh - 6); pdf.cell(boxW - 6, 4, f'PAYÉ LE {receipt["paid_at"]}' if receipt else f'A PAYER AVANT LE {due}', align='L')
    pdf.set_xy(boxX + 3, my + mh - 6); pdf.cell(boxW - 6, 4, 'أدي بتاريخ' if receipt else 'يؤدى قبل', align='R')

    # ── NOTE LINE (merged bill: how much of the combined charge is settled) ─
    if note_line:
        pdf.set_font('F', '', 6.8); pdf.set_text_color(*SLATE)
        pdf.set_xy(L, sy + SH - 15.2); pdf.cell(W, 4, note_line, align='C')

    # ── PAYMENT STATUS (required field; absent from reference) ───────────
    st = bill['status']
    if st == 'paid':
        paid_dt = (bill.get('last_paid_at') or '')[:10]
        stxt = (f'ÉTAT : PAYÉ  /  الحالة : مدفوع    —    Payé le {paid_dt}'
                if paid_dt else 'ÉTAT : PAYÉ  /  الحالة : مدفوع')
    elif st == 'partial':
        stxt = f'ÉTAT : PARTIEL  /  الحالة : جزئي    —    Payé {bill["amount_paid"]:.2f} DH'
    else:
        stxt = 'ÉTAT : IMPAYÉ  /  الحالة : غير مدفوع'
    scy = sy + SH - 11
    rule(L, scy, R, SILVER, 0.3)
    pdf.set_font('F', 'B', 7.5); pdf.set_text_color(*BLACK)
    if receipt:
        left = max(0.0, round(bill['amount_due'] - bill['amount_paid'], 2))
        stxt = ('ÉTAT : PAYÉ  /  الحالة : مدفوع' if st == 'paid'
                else f'RESTE DÛ : {left:.2f} DH  /  الباقي')
        pdf.set_xy(L, scy + 1.2); pdf.cell(W / 2, 4.5, stxt, align='L')
        pdf.set_font('F', '', 7.5)
        pdf.set_xy(L + W / 2, scy + 1.2)
        pdf.cell(W / 2, 4.5, 'Signature caissier / توقيع أمين الصندوق : ____________________', align='R')
    else:
        pdf.set_xy(L, scy + 1.2); pdf.cell(W, 4.5, stxt, align='C')

    # ── FOOTER (contact) ─────────────────────────────────────────────────
    pdf.set_font('F', '', 7); pdf.set_text_color(*SLATE)
    pdf.set_xy(L, sy + SH - 5.5)
    pdf.cell(W, 4, f'TEL : {CONTACT_TEL}      MAIL : {CONTACT_EMAIL.upper()}', align='C')


def _new_avis_pdf():
    """Fresh A4 portrait FPDF with the F font family + Arabic shaping ready."""
    import os, sys
    from fpdf import FPDF
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    from pdf_fonts import FONT_REG, FONT_BD
    pdf = FPDF(orientation='P', unit='mm', format='A4')
    pdf.set_auto_page_break(False)
    pdf.add_font('F', '',  FONT_REG)
    pdf.add_font('F', 'B', FONT_BD)
    pdf.set_text_shaping(True)
    return pdf


# Slip geometry shared by single + batch (3 slips per A4 page)
_PAGE_M = 7
_GUTTER = 4
_SLIP_W = round(210 - 2 * _PAGE_M, 2)
_SLIP_H = round((297 - 2 * _PAGE_M - 2 * _GUTTER) / 3, 2)


def _generate_bill_pdf(bill):
    """Single Avis de paiement — one slip at the top of an A4 page."""
    pdf = _new_avis_pdf()
    pdf.add_page()
    _draw_avis_slip(pdf, bill, _PAGE_M, _PAGE_M, _SLIP_W, _SLIP_H)
    return bytes(pdf.output())


def _generate_batch_pdf(bills_list):
    """
    Print-all Avis: 3 professional slips per A4 page (1 col × 3 rows),
    separated by dashed cut lines. Uses the shared _draw_avis_slip renderer.
    """
    pdf = _new_avis_pdf()
    for page_start in range(0, len(bills_list), 3):
        pdf.add_page()
        page_bills = bills_list[page_start:page_start + 3]
        for idx, bill in enumerate(page_bills):
            sy = _PAGE_M + idx * (_SLIP_H + _GUTTER)
            _draw_avis_slip(pdf, bill, _PAGE_M, sy, _SLIP_W, _SLIP_H)

        # Thin solid separators in the gutters between slips (matches the
        # reference sheet, which stacks 3 identical slips split by hairlines).
        pdf.set_draw_color(*BLACK)
        pdf.set_line_width(0.2)
        for gap_idx in range(1, len(page_bills)):
            cut_y = _PAGE_M + gap_idx * _SLIP_H + (gap_idx - 0.5) * _GUTTER
            pdf.line(_PAGE_M, cut_y, 210 - _PAGE_M, cut_y)

    return bytes(pdf.output())


def _merge_two_bills(b1, b2):
    """
    Build a single MERGED 'virtual' bill from two consecutive monthly bills for
    display only — nothing is written to the DB and no meter delta is recomputed.
    Values come straight from the two stored records:

      • consommation = cons1 + cons2 (each month's own stored consumption summed)
      • montant / maintenance / pénalité = per-month sums (maintenance is charged
        per month by readings.py:_compute_bill, so two months = two fees)
      • ancien = month-1 ancien, nouveau = month-2 nouveau (full span)
      • amount_due (shown as TOTAL) = UNPAID remainder across both months only —
        an already-paid month contributes 0, settled money is never shown as due
      • status/note reflect what has already been paid

    Returns (merged_bill_dict, mois_fr, mois_ar, consumption, note_line).
    """
    def cons(b):
        return max(0.0, round((b['new_reading'] or 0) - (b['old_reading'] or 0), 2))
    def pen(b):
        return (b.get('late_fees', 0) or 0) + (b.get('penalty_amount', 0) or 0)
    def remaining(b):
        return max(0.0, round((b['amount_due'] or 0) - (b['amount_paid'] or 0), 2))

    consumption   = round(cons(b1) + cons(b2), 2)
    combined_due  = round(remaining(b1) + remaining(b2), 2)
    paid_total    = round((b1['amount_paid'] or 0) + (b2['amount_paid'] or 0), 2)

    if combined_due <= 0:
        status = 'paid'
    elif paid_total > 0:
        status = 'partial'
    else:
        status = 'unpaid'

    ids = sorted([b1['id'], b2['id']])
    dates = [d for d in (b1.get('last_paid_at'), b2.get('last_paid_at')) if d]
    last_paid = max(dates) if dates else None

    merged = {
        'id':            f'{ids[0]}-{ids[1]}',
        'customer_id':   b1['customer_id'],
        'customer_name': b1['customer_name'],
        'meter_number':  b1['meter_number'],
        'billing_round': b1['billing_round'],
        'old_reading':   b1['old_reading'],
        'new_reading':   b2['new_reading'],
        'water_charge':  round((b1['water_charge'] or 0) + (b2['water_charge'] or 0), 2),
        'maintenance':   round((b1['maintenance'] or 0) + (b2['maintenance'] or 0), 2),
        'late_fees':     round(pen(b1) + pen(b2), 2),
        'penalty_amount': 0,
        'amount_due':    combined_due,
        'amount_paid':   paid_total,
        'status':        status,
        'year':          b2['year'],
        'month':         b2['month'],
        'issue_date':    b2.get('issue_date'),
        'last_paid_at':  last_paid,
    }

    if b1['year'] == b2['year']:
        mois_fr = f'{MONTHS_FR[b1["month"]].upper()} - {MONTHS_FR[b2["month"]].upper()} {b1["year"]}'
        mois_ar = f'{MONTHS_AR[b1["month"]]} - {MONTHS_AR[b2["month"]]} {b1["year"]}'
    else:
        mois_fr = f'{MONTHS_FR[b1["month"]].upper()} {b1["year"]} - {MONTHS_FR[b2["month"]].upper()} {b2["year"]}'
        mois_ar = f'{MONTHS_AR[b1["month"]]} {b1["year"]} - {MONTHS_AR[b2["month"]]} {b2["year"]}'

    # Explain any gap between the full combined charge and the amount due.
    note_line = None
    if paid_total > 0:
        dt = (last_paid or '')[:10]
        note_line = (f'Dont {paid_total:.2f} DH déjà payé' + (f' le {dt}' if dt else '')
                     + f'  /  منها {paid_total:.2f} د.ه مؤداة')

    return merged, mois_fr, mois_ar, consumption, note_line


def _draw_merged_slip(pdf, b1, b2, sx, sy, SW, SH):
    """One MERGED 2-month bill rendered with the EXACT single-avis template."""
    merged, mois_fr, mois_ar, consumption, note_line = _merge_two_bills(b1, b2)
    _draw_avis_slip(pdf, merged, sx, sy, SW, SH,
                    mois_fr=mois_fr, mois_ar=mois_ar,
                    consumption_override=consumption, note_line=note_line)


def _generate_double_pdf(pairs):
    """
    Merged 2-month bills: each customer's two consecutive monthly records are
    combined into ONE bill block (not two) and rendered with the approved
    single-avis template — 3 per A4 page, split by hairlines. Presentation only:
    no DB write, no recalculation (see `_merge_two_bills`).
    """
    pdf = _new_avis_pdf()
    for page_start in range(0, len(pairs), 3):
        pdf.add_page()
        page = pairs[page_start:page_start + 3]
        for idx, (b1, b2) in enumerate(page):
            sy = _PAGE_M + idx * (_SLIP_H + _GUTTER)
            _draw_merged_slip(pdf, b1, b2, _PAGE_M, sy, _SLIP_W, _SLIP_H)
        pdf.set_draw_color(*BLACK); pdf.set_line_width(0.2)
        for gap_idx in range(1, len(page)):
            cut_y = _PAGE_M + gap_idx * _SLIP_H + (gap_idx - 0.5) * _GUTTER
            pdf.line(_PAGE_M, cut_y, 210 - _PAGE_M, cut_y)
    return bytes(pdf.output())
