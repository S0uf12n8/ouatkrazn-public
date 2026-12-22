"""
Shared PDF header assets: association identity, contact info, logo, and a
reusable header-block drawer used by every PDF generator (bills, annual,
unpaid). Keeps the logo path / name / contact in ONE place.
"""
import os

_BASE = os.path.dirname(os.path.abspath(__file__))

# Logo lives under backend/static/logo/logo.png
LOGO_PATH = os.path.join(_BASE, 'static', 'logo', 'logo.png')

# Association identity (single source of truth)
ASSOC_AR = 'جمعية وتكرازن للتنمية و الاعمال الجتماعية'
ASSOC_FR = 'Association Watkrazen pour Développement et les Affaires Sociales'

# Contact info shown in every PDF header
CONTACT_EMAIL = 'contact@example.com'
CONTACT_TEL   = '0600000000'
CONTACT_LINE  = f'Email: {CONTACT_EMAIL}   |   Tél: {CONTACT_TEL}'


def draw_logo(pdf, x, y, size_mm=30):
    """
    Draw the logo at (x, y) fitted to size_mm width, height auto-scaled to
    preserve the image's aspect ratio (the logo is landscape, not square).
    Returns True if drawn, False if the file is missing/unreadable
    (never raises — the caller keeps name + contact regardless).
    """
    if not os.path.exists(LOGO_PATH):
        return False
    try:
        pdf.image(LOGO_PATH, x, y, w=size_mm)   # h=0 -> keep aspect ratio
        return True
    except Exception:
        return False


def draw_identity_block(pdf, x, y, name_color, sub_color,
                        logo_mm=30, text_w=140,
                        name_size=11, fr_size=7.5, contact_size=7.5):
    """
    Draw: logo (top-left) + association name (AR over FR, stacked) +
    contact line below. If the logo is missing, the text starts at x and
    nothing crashes.

    `pdf` must already have the 'F' font family registered.
    Returns the x where any right-side header content may begin
    (i.e. just past the logo), and the text x used.
    """
    drew = draw_logo(pdf, x, y, logo_mm)
    tx = x + logo_mm + 5 if drew else x

    pdf.set_font('F', 'B', name_size)
    pdf.set_text_color(*name_color)
    pdf.set_xy(tx, y + 1)
    pdf.cell(text_w, 6, ASSOC_AR, align='L')

    pdf.set_font('F', '', fr_size)
    pdf.set_xy(tx, y + 8.5)
    pdf.cell(text_w, 5, ASSOC_FR, align='L')

    pdf.set_font('F', '', contact_size)
    pdf.set_text_color(*sub_color)
    pdf.set_xy(tx, y + 14.5)
    pdf.cell(text_w, 4.5, CONTACT_LINE, align='L')

    return tx
