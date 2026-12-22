"""
Shared font paths for all PDF generators.
Tahoma (bundled in backend/fonts/) has full Arabic + Latin support.
"""
import os

_FONTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fonts')

FONT_REG = os.path.join(_FONTS, 'Tahoma-Regular.ttf')
FONT_BD  = os.path.join(_FONTS, 'Tahoma-Bold.ttf')

# No bundled copy (e.g. the public repo): use the Tahoma installed with Windows.
_WIN_FONTS = os.path.join(os.environ.get('WINDIR', r'C:\Windows'), 'Fonts')
if not os.path.exists(FONT_REG):
    FONT_REG = os.path.join(_WIN_FONTS, 'tahoma.ttf')
if not os.path.exists(FONT_BD):
    FONT_BD = os.path.join(_WIN_FONTS, 'tahomabd.ttf')


def setup_pdf(pdf):
    """Register Tahoma and enable Arabic shaping on an fpdf2 instance."""
    pdf.add_font('F', '',  FONT_REG)
    pdf.add_font('F', 'B', FONT_BD)
    pdf.set_text_shaping(True)
