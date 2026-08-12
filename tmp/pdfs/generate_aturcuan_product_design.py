from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph


ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / 'output' / 'pdf' / 'Dokumen_Desain_Produk_AturCuan_TikTok_Shop.pdf'
LOGO_WHITE = ROOT / 'public' / 'logo-aturcuan-wordmark-white.png'
LOGO_DARK = ROOT / 'public' / 'logo-aturcuan-wordmark.png'

PAGE_W, PAGE_H = A4
MARGIN_X = 46

INK = HexColor('#111827')
MUTED = HexColor('#5B6472')
GREEN = HexColor('#0E9F6E')
GREEN_DARK = HexColor('#087A55')
GREEN_SOFT = HexColor('#E7F7F1')
TEAL = HexColor('#0891B2')
BLUE_SOFT = HexColor('#EAF6FB')
SLATE = HexColor('#334155')
LINE = HexColor('#D9E0E7')
PAPER = HexColor('#FFFFFF')
PAGE_BG = HexColor('#F5F7F8')
CARD = HexColor('#FFFFFF')
DARK = HexColor('#0F172A')
AMBER = HexColor('#F59E0B')
AMBER_SOFT = HexColor('#FFF7E6')


def top_to_y(top: float) -> float:
    return PAGE_H - top


def rounded_box(c, x, top, w, h, fill, stroke=None, radius=12, line_width=0.8):
    c.setLineWidth(line_width)
    c.setFillColor(fill)
    c.setStrokeColor(stroke or fill)
    c.roundRect(x, top_to_y(top) - h, w, h, radius, fill=1, stroke=1 if stroke else 0)


def line(c, x1, top1, x2, top2, color=LINE, width=0.8):
    c.setStrokeColor(color)
    c.setLineWidth(width)
    c.line(x1, top_to_y(top1), x2, top_to_y(top2))


def arrow(c, x1, top1, x2, top2, color=GREEN, width=1.6, size=6):
    line(c, x1, top1, x2, top2, color, width)
    dx = x2 - x1
    dy = top_to_y(top2) - top_to_y(top1)
    length = (dx * dx + dy * dy) ** 0.5 or 1
    ux, uy = dx / length, dy / length
    px, py = -uy, ux
    end_x, end_y = x2, top_to_y(top2)
    a = (end_x - ux * size - px * size * 0.65, end_y - uy * size - py * size * 0.65)
    b = (end_x - ux * size + px * size * 0.65, end_y - uy * size + py * size * 0.65)
    c.setFillColor(color)
    c.setStrokeColor(color)
    path = c.beginPath()
    path.moveTo(end_x, end_y)
    path.lineTo(*a)
    path.lineTo(*b)
    path.close()
    c.drawPath(path, fill=1, stroke=0)


def paragraph(c, text, x, top, width, font_size=9.5, leading=None, color=INK, bold=False, align=0):
    leading = leading or font_size * 1.38
    style = ParagraphStyle(
        name=f'p{font_size}{bold}{align}',
        fontName='Helvetica-Bold' if bold else 'Helvetica',
        fontSize=font_size,
        leading=leading,
        textColor=color,
        alignment=align,
        spaceAfter=0,
        spaceBefore=0,
    )
    value = escape(text).replace('\n', '<br/>')
    p = Paragraph(value, style)
    _, height = p.wrap(width, 1000)
    p.drawOn(c, x, top_to_y(top) - height)
    return height


def label(c, text, x, top, color=GREEN, size=8.2):
    c.setFillColor(color)
    c.setFont('Helvetica-Bold', size)
    c.drawString(x, top_to_y(top), text.upper())


def page_header(c, title, page_num):
    c.setFillColor(PAGE_BG)
    c.rect(0, 0, PAGE_W, PAGE_H, fill=1, stroke=0)
    c.setFillColor(PAPER)
    c.rect(0, top_to_y(67), PAGE_W, 67, fill=1, stroke=0)
    if LOGO_DARK.exists():
        image = ImageReader(str(LOGO_DARK))
        iw, ih = image.getSize()
        h = 20
        c.drawImage(image, MARGIN_X, top_to_y(30) - h, width=iw / ih * h, height=h, mask='auto')
    else:
        c.setFillColor(GREEN_DARK)
        c.setFont('Helvetica-Bold', 14)
        c.drawString(MARGIN_X, top_to_y(31), 'AturCuan')
    c.setFillColor(INK)
    c.setFont('Helvetica-Bold', 11.5)
    c.drawRightString(PAGE_W - MARGIN_X, top_to_y(31), title)
    line(c, MARGIN_X, 51, PAGE_W - MARGIN_X, 51, LINE)
    footer(c, page_num)


def footer(c, page_num):
    line(c, MARGIN_X, 800, PAGE_W - MARGIN_X, 800, LINE)
    c.setFillColor(MUTED)
    c.setFont('Helvetica', 7.6)
    c.drawString(MARGIN_X, top_to_y(816), 'AturCuan - Dokumen Desain Produk untuk Integrasi TikTok Shop')
    c.drawRightString(PAGE_W - MARGIN_X, top_to_y(816), f'{page_num} / 7')


def section_title(c, kicker, title, subtitle=None):
    label(c, kicker, MARGIN_X, 95)
    title_top = 113
    title_height = paragraph(
        c,
        title,
        MARGIN_X,
        title_top,
        PAGE_W - 2 * MARGIN_X,
        18.5,
        23,
        INK,
        True,
    )
    content_top = title_top + title_height + 22
    if subtitle:
        subtitle_top = title_top + title_height + 8
        subtitle_height = paragraph(
            c,
            subtitle,
            MARGIN_X,
            subtitle_top,
            PAGE_W - 2 * MARGIN_X,
            9.2,
            13.5,
            MUTED,
        )
        content_top = subtitle_top + subtitle_height + 22
    return max(205, content_top)


def card_heading(c, title, x, top, width, icon=None, icon_bg=GREEN_SOFT, icon_color=GREEN_DARK):
    if icon:
        c.setFillColor(icon_bg)
        c.circle(x + 12, top_to_y(top + 12), 12, fill=1, stroke=0)
        c.setFillColor(icon_color)
        c.setFont('Helvetica-Bold', 10)
        c.drawCentredString(x + 12, top_to_y(top + 15), icon)
        paragraph(c, title, x + 32, top + 3, width - 32, 10.2, 13, INK, True)
    else:
        paragraph(c, title, x, top, width, 10.2, 13, INK, True)


def numbered_step(c, number, title, body, x, top, width, last=False):
    c.setFillColor(GREEN)
    c.circle(x + 17, top_to_y(top + 17), 17, fill=1, stroke=0)
    c.setFillColor(white)
    c.setFont('Helvetica-Bold', 12)
    c.drawCentredString(x + 17, top_to_y(top + 21), str(number))
    paragraph(c, title, x + 45, top + 2, width - 45, 10.5, 13, INK, True)
    paragraph(c, body, x + 45, top + 19, width - 45, 8.8, 12, MUTED)
    if not last:
        line(c, x + 17, top + 37, x + 17, top + 70, HexColor('#B8E6D5'), 2)


def pill(c, text, x, top, fill=GREEN_SOFT, color=GREEN_DARK, size=8):
    padding_x = 9
    width = stringWidth(text, 'Helvetica-Bold', size) + padding_x * 2
    h = 19
    rounded_box(c, x, top, width, h, fill, None, radius=9.5)
    c.setFillColor(color)
    c.setFont('Helvetica-Bold', size)
    c.drawString(x + padding_x, top_to_y(top + 13), text)
    return width


def draw_cover(c):
    c.setFillColor(DARK)
    c.rect(0, 0, PAGE_W, PAGE_H, fill=1, stroke=0)
    c.setFillColor(HexColor('#123B35'))
    c.circle(PAGE_W - 5, PAGE_H - 14, 172, fill=1, stroke=0)
    c.setFillColor(HexColor('#0B5D47'))
    c.circle(PAGE_W - 60, PAGE_H - 64, 112, fill=1, stroke=0)
    c.setFillColor(HexColor('#07382D'))
    c.circle(35, 98, 120, fill=1, stroke=0)

    if LOGO_WHITE.exists():
        image = ImageReader(str(LOGO_WHITE))
        iw, ih = image.getSize()
        h = 34
        c.drawImage(image, MARGIN_X, top_to_y(68) - h, width=iw / ih * h, height=h, mask='auto')
    else:
        c.setFillColor(white)
        c.setFont('Helvetica-Bold', 20)
        c.drawString(MARGIN_X, top_to_y(60), 'AturCuan')

    label(c, 'DOKUMEN DESAIN PRODUK', MARGIN_X, 178, HexColor('#8DE2C3'), 9)
    paragraph(c, 'AturCuan dan\nIntegrasi TikTok Shop', MARGIN_X, 206, 435, 31, 38, white, True)
    paragraph(
        c,
        'Dokumen ini menjelaskan rancangan produk, alur penggunaan, aliran data, fitur utama, dan perlindungan data untuk integrasi TikTok Shop dalam AturCuan.',
        MARGIN_X,
        304,
        405,
        11.2,
        17,
        HexColor('#D7E5E1'),
    )

    rounded_box(c, MARGIN_X, 418, 368, 111, HexColor('#FFFFFF'), None, 14)
    label(c, 'RINGKASAN', MARGIN_X + 20, 442, GREEN_DARK, 8)
    paragraph(c, 'AturCuan adalah aplikasi keuangan UMKM dan penjual online. Integrasi ini membantu pemilik toko meninjau pesanan, katalog, biaya, dan performa penjualan TikTok Shop dari satu dashboard.', MARGIN_X + 20, 459, 328, 10.1, 15, INK)

    c.setFillColor(HexColor('#BAD9D0'))
    c.setFont('Helvetica', 9)
    c.drawString(MARGIN_X, top_to_y(702), 'Versi 1.0')
    c.drawString(MARGIN_X, top_to_y(722), '12 Agustus 2026')
    c.drawString(MARGIN_X, top_to_y(742), 'https://aturcuan.com')
    c.setFillColor(HexColor('#BAD9D0'))
    c.setFont('Helvetica', 8)
    c.drawRightString(PAGE_W - MARGIN_X, top_to_y(790), 'Dokumen untuk pengajuan dan peninjauan produk')
    c.showPage()


def draw_overview(c):
    page_header(c, 'Ringkasan Produk', 2)
    top = section_title(
        c,
        '01 - KONSEP PRODUK',
        'Satu pusat kontrol untuk keuangan dan marketplace.',
        'AturCuan membantu UMKM menyatukan informasi transaksi dan operasional penjualan untuk mengambil keputusan yang lebih cepat.',
    )
    x = MARGIN_X
    col_gap = 16
    left_w = 240
    right_w = PAGE_W - 2 * MARGIN_X - left_w - col_gap

    rounded_box(c, x, top, left_w, 214, CARD, None, 14)
    card_heading(c, 'Apa itu AturCuan?', x + 20, top + 20, left_w - 40, 'A')
    paragraph(c, 'Aplikasi web untuk mencatat pemasukan dan pengeluaran, mengelola rekening dan kantong alokasi, melihat laporan, serta memantau aktivitas operasional bisnis.', x + 20, top + 58, left_w - 40, 9.2, 13.2, MUTED)
    line(c, x + 20, top + 130, x + left_w - 20, top + 130)
    label(c, 'PENGGUNA UTAMA', x + 20, top + 152, GREEN_DARK, 7.8)
    paragraph(c, 'Owner UMKM, admin operasional, dan penjual online yang ingin memahami kondisi keuangan dan kinerja penjualan toko.', x + 20, top + 168, left_w - 40, 9.1, 13, INK)

    x2 = x + left_w + col_gap
    rounded_box(c, x2, top, right_w, 214, HexColor('#EAF8F3'), None, 14)
    card_heading(c, 'Tujuan integrasi TikTok Shop', x2 + 20, top + 20, right_w - 40, 'T', HexColor('#CFF3E3'), GREEN_DARK)
    paragraph(c, 'Memberi penjual tampilan yang terstruktur untuk menganalisis katalog, pesanan, nilai penjualan, biaya marketplace, dan informasi penyelesaian dana yang tersedia pada akses toko mereka.', x2 + 20, top + 58, right_w - 40, 9.2, 13.2, INK)
    pill(c, 'OAuth berbasis persetujuan penjual', x2 + 20, top + 153)
    pill(c, 'Data per workspace toko', x2 + 20, top + 181, BLUE_SOFT, TEAL)

    principles_top = top + 235
    rounded_box(c, MARGIN_X, principles_top, PAGE_W - 2 * MARGIN_X, 250, CARD, None, 14)
    label(c, 'PRINSIP PRODUK', MARGIN_X + 22, principles_top + 25, GREEN_DARK, 8)
    paragraph(c, 'Integrasi dibangun sebagai alat baca, normalisasi, dan analisis data operasional. Pemilik toko tetap memegang kendali atas proses otorisasi, sinkronisasi, dan pencabutan koneksi.', MARGIN_X + 22, principles_top + 42, PAGE_W - 2 * MARGIN_X - 44, 13, 18, INK, True)

    cards = [
        ('Relevan', 'Data toko dipetakan ke kebutuhan finansial UMKM, bukan sekadar daftar pesanan.'),
        ('Terukur', 'Rentang tanggal, status pesanan, dan data produk membantu review operasional harian.'),
        ('Terkendali', 'Akses dan koneksi dipisahkan per workspace perusahaan.'),
    ]
    card_w = (PAGE_W - 2 * MARGIN_X - 44 - 24) / 3
    for index, (title, body) in enumerate(cards):
        cx = MARGIN_X + 22 + index * (card_w + 12)
        card_top = principles_top + 123
        rounded_box(c, cx, card_top, card_w, 95, HexColor('#F7FAF9'), LINE, 11)
        c.setFillColor(GREEN)
        c.circle(cx + 15, top_to_y(card_top + 17), 4, fill=1, stroke=0)
        paragraph(c, title, cx + 27, card_top + 7, card_w - 39, 10, 12, INK, True)
        paragraph(c, body, cx + 15, card_top + 30, card_w - 30, 8.3, 11.5, MUTED)
    c.showPage()


def draw_user_flow(c):
    page_header(c, 'Alur Pengguna', 3)
    content_top = section_title(
        c,
        '02 - ALUR PENGGUNA',
        'Dari otorisasi toko sampai insight operasional.',
        'Alur dibuat singkat agar penjual dapat menghubungkan toko dan mulai membaca data marketplace tanpa memindahkan pekerjaan utama ke platform lain.',
    )
    rounded_box(c, MARGIN_X, content_top, 310, 432, CARD, None, 14)
    label(c, 'ALUR UTAMA', MARGIN_X + 22, content_top + 25, GREEN_DARK, 8)
    steps = [
        ('Masuk ke AturCuan', 'Pengguna masuk dan memilih workspace bisnis yang sesuai.'),
        ('Buka menu Marketplace', 'Pengguna memilih TikTok Shop sebagai platform yang ingin dihubungkan.'),
        ('Hubungkan toko', 'AturCuan mengarahkan pengguna ke halaman otorisasi resmi TikTok Shop.'),
        ('Berikan persetujuan', 'Pemilik toko menyetujui akses berdasarkan scope yang tersedia untuk aplikasi.'),
        ('Sinkronisasi data', 'Produk, pesanan, keuangan, dan data lain yang diizinkan diambil ke workspace.'),
        ('Tinjau dan ambil tindakan', 'Pengguna memantau metrik, pesanan, biaya, dan kebutuhan operasional.'),
    ]
    for i, (title, body) in enumerate(steps):
        numbered_step(c, i + 1, title, body, MARGIN_X + 22, content_top + 50 + i * 61, 266, last=i == len(steps) - 1)

    right_x = MARGIN_X + 326
    rounded_box(c, right_x, content_top, PAGE_W - right_x - MARGIN_X, 205, HexColor('#EAF8F3'), None, 14)
    label(c, 'HASIL YANG DILIHAT PENGGUNA', right_x + 20, content_top + 25, GREEN_DARK, 8)
    results = [
        'Status koneksi toko dan waktu sinkronisasi terakhir.',
        'Ringkasan pesanan dan nilai penjualan pada periode terpilih.',
        'Daftar produk dan SKU untuk kebutuhan pengendalian biaya.',
        'Indikator biaya marketplace, settlement, dan performa iklan bila tersedia.',
    ]
    y = content_top + 51
    for item in results:
        c.setFillColor(GREEN)
        c.circle(right_x + 25, top_to_y(y + 7), 3.3, fill=1, stroke=0)
        height = paragraph(c, item, right_x + 38, y, PAGE_W - right_x - MARGIN_X - 58, 8.7, 12.2, INK)
        y += height + 13

    cases_top = content_top + 221
    rounded_box(c, right_x, cases_top, PAGE_W - right_x - MARGIN_X, 211, CARD, None, 14)
    label(c, 'KASUS PENGGUNAAN UTAMA', right_x + 20, cases_top + 25, GREEN_DARK, 8)
    use_cases = [
        ('Review harian', 'Owner mengecek order baru, status order, dan nilai penjualan pada periode berjalan.'),
        ('Kontrol margin', 'Admin membandingkan HPP yang diatur di AturCuan dengan nilai pesanan dan biaya marketplace.'),
        ('Persiapan operasional', 'Tim melihat daftar order dan ringkasan kebutuhan pemenuhan untuk membantu proses internal.'),
    ]
    y = cases_top + 49
    for title, body in use_cases:
        paragraph(c, title, right_x + 20, y, PAGE_W - right_x - MARGIN_X - 40, 9.3, 12, INK, True)
        h = paragraph(c, body, right_x + 20, y + 16, PAGE_W - right_x - MARGIN_X - 40, 8.35, 11.4, MUTED)
        y += h + 31
    c.showPage()


def draw_data_flow(c):
    page_header(c, 'Aliran Data', 4)
    diagram_top = section_title(
        c,
        '03 - ALIRAN DATA',
        'Data bergerak melalui otorisasi penjual dan layanan backend terlindungi.',
        'AturCuan hanya memproses data toko yang telah diotorisasi. Kredensial marketplace tidak dikirim kembali ke browser pengguna.',
    )
    diagram_w = PAGE_W - 2 * MARGIN_X
    diagram_h = 306
    rounded_box(c, MARGIN_X, diagram_top, diagram_w, diagram_h, CARD, None, 14)
    label(c, 'DIAGRAM ALUR DATA', MARGIN_X + 22, diagram_top + 26, GREEN_DARK, 8)

    inner_x = MARGIN_X + 22
    inner_w = diagram_w - 44
    node_w = 88
    node_h = 64
    node_gap = (inner_w - 4 * node_w) / 3
    node_top = diagram_top + 72
    node_x = [inner_x + index * (node_w + node_gap) for index in range(4)]
    nodes = [
        (node_x[0], node_top, node_w, node_h, 'Penjual\nTikTok Shop', BLUE_SOFT, TEAL),
        (node_x[1], node_top, node_w, node_h, 'Aplikasi Web\nAturCuan', GREEN_SOFT, GREEN_DARK),
        (node_x[2], node_top, node_w, node_h, 'Otorisasi\nTikTok Shop', AMBER_SOFT, AMBER),
        (node_x[3], node_top, node_w, node_h, 'Backend\nAturCuan', HexColor('#EDEFFB'), HexColor('#5B5BD6')),
    ]
    for x, top, w, h, text, fill, color in nodes:
        rounded_box(c, x, top, w, h, fill, None, 12)
        paragraph(c, text, x + 7, top + 16, w - 14, 8.4, 11, color, True, 1)

    connector_labels = ['mulai koneksi', 'OAuth', 'callback']
    connector_y = node_top + node_h / 2
    for index, connector_label in enumerate(connector_labels):
        start_x = node_x[index] + node_w
        end_x = node_x[index + 1]
        arrow(c, start_x, connector_y, end_x, connector_y)
        paragraph(
            c,
            connector_label,
            start_x - 3,
            node_top + node_h + 9,
            end_x - start_x + 6,
            6.1,
            7.5,
            MUTED,
            False,
            1,
        )

    secondary_top = node_top + 153
    storage_w = 126
    dashboard_w = 146
    backend_center = node_x[3] + node_w / 2
    storage_x = backend_center - storage_w / 2
    dashboard_x = node_x[1] - 18
    arrow(c, backend_center, node_top + node_h, backend_center, secondary_top - 8, GREEN, 1.5)
    rounded_box(c, storage_x, secondary_top, storage_w, 62, DARK, None, 12)
    paragraph(c, 'Penyimpanan aman\nper workspace', storage_x + 9, secondary_top + 17, storage_w - 18, 8.5, 11.5, white, True, 1)
    rounded_box(c, dashboard_x, secondary_top, dashboard_w, 62, HexColor('#EAF8F3'), None, 12)
    paragraph(c, 'Dashboard Marketplace\nAturCuan', dashboard_x + 9, secondary_top + 17, dashboard_w - 18, 8.5, 11.5, GREEN_DARK, True, 1)
    arrow(c, storage_x, secondary_top + 31, dashboard_x + dashboard_w, secondary_top + 31, GREEN, 1.5)

    data_top = diagram_top + diagram_h + 20
    rounded_box(c, MARGIN_X, data_top, PAGE_W - 2 * MARGIN_X, 146, HexColor('#F7FAF9'), None, 14)
    label(c, 'DATA YANG DIOLAH DALAM WORKSPACE PENJUAL', MARGIN_X + 22, data_top + 26, GREEN_DARK, 8)
    data_points = [
        ('Katalog', 'nama produk, SKU, status dan informasi pendukung produk.'),
        ('Pesanan', 'nomor order, status, item, nilai transaksi, dan waktu pesanan.'),
        ('Keuangan', 'fee marketplace, settlement, refund atau data keuangan yang tersedia di scope.'),
        ('Iklan', 'data performa iklan bila tersedia untuk aplikasi dan toko yang terhubung.'),
    ]
    cols = 2
    card_w = (PAGE_W - 2 * MARGIN_X - 44 - 12) / cols
    for index, (title, body) in enumerate(data_points):
        col = index % cols
        row = index // cols
        cx = MARGIN_X + 22 + col * (card_w + 12)
        cy = data_top + 50 + row * 45
        c.setFillColor(GREEN)
        c.circle(cx + 5, top_to_y(cy + 7), 3, fill=1, stroke=0)
        paragraph(c, title, cx + 17, cy, card_w - 20, 8.8, 11, INK, True)
        paragraph(c, body, cx + 17, cy + 14, card_w - 20, 7.5, 10, MUTED)
    c.showPage()


def draw_features(c):
    page_header(c, 'Fitur Utama', 5)
    table_top = section_title(
        c,
        '04 - FITUR UTAMA',
        'Ruang lingkup integrasi yang dirancang untuk penjual.',
        'Fitur dibuat agar data dari TikTok Shop dapat dibaca dalam konteks operasional dan finansial bisnis, dengan akses sesuai izin yang diberikan.',
    )

    rows = [
        ('Koneksi TikTok Shop', 'OAuth toko', 'Menghubungkan toko berdasarkan persetujuan pemilik toko dan menampilkan status koneksi.'),
        ('Katalog dan SKU', 'Produk dan varian', 'Menampilkan katalog toko, produk aktif, SKU, serta ruang untuk pengaturan HPP per produk.'),
        ('Pesanan', 'Order dan status', 'Menampilkan pesanan terstruktur dengan filter periode, status, pencarian, dan indikator analisis.'),
        ('Keuangan toko', 'Fee dan settlement', 'Mengolah data biaya marketplace dan settlement yang tersedia untuk membantu pembacaan nilai bersih.'),
        ('Analitik operasional', 'Ringkasan dan KPI', 'Menampilkan metrik penjualan, biaya, laba estimasi, dan perbandingan periode dalam dashboard.'),
        ('Sinkronisasi', 'Manual, terjadwal, webhook', 'Memperbarui data melalui sinkronisasi pengguna, proses terjadwal, atau event webhook terverifikasi.'),
    ]
    table_x = MARGIN_X
    table_w = PAGE_W - 2 * MARGIN_X
    headers = [('Fitur', 0.23), ('Sumber data', 0.22), ('Nilai untuk pengguna', 0.55)]
    col_x = [table_x]
    for _, ratio in headers:
        col_x.append(col_x[-1] + table_w * ratio)
    rounded_box(c, table_x, table_top, table_w, 40, DARK, None, 12)
    for i, (title, _) in enumerate(headers):
        paragraph(c, title, col_x[i] + 14, table_top + 13, col_x[i + 1] - col_x[i] - 28, 8.6, 11, white, True)
    row_h = 62
    for index, (feature, source, value) in enumerate(rows):
        top = table_top + 40 + index * row_h
        fill = CARD if index % 2 == 0 else HexColor('#F8FAFB')
        rounded_box(c, table_x, top, table_w, row_h - 1, fill, None, 0)
        line(c, table_x, top + row_h - 1, table_x + table_w, top + row_h - 1, LINE, 0.6)
        paragraph(c, feature, col_x[0] + 14, top + 12, col_x[1] - col_x[0] - 28, 8.9, 11.7, INK, True)
        paragraph(c, source, col_x[1] + 14, top + 12, col_x[2] - col_x[1] - 28, 8.4, 11.4, GREEN_DARK, True)
        paragraph(c, value, col_x[2] + 14, top + 10, col_x[3] - col_x[2] - 28, 8.3, 11.4, MUTED)

    note_top = table_top + 448
    rounded_box(c, MARGIN_X, note_top, table_w, 56, AMBER_SOFT, None, 12)
    paragraph(c, 'Catatan ruang lingkup: ketersediaan data mengikuti persetujuan penjual, scope API, wilayah, dan status approval TikTok Shop. AturCuan tidak mengubah listing atau status pesanan TikTok Shop melalui alur integrasi ini.', MARGIN_X + 18, note_top + 16, table_w - 36, 8.45, 12, INK)
    c.showPage()


def draw_interface_design(c):
    page_header(c, 'Desain Layar', 6)
    screen_top = section_title(
        c,
        '05 - DESAIN ANTARMUKA',
        'Marketplace dirancang sebagai area kerja yang ringkas dan mudah dibaca.',
        'Skematik ini menggambarkan struktur layar utama - bukan tangkapan layar data pengguna.',
    )

    sx, st, sw, sh = MARGIN_X, screen_top, PAGE_W - 2 * MARGIN_X, 420
    rounded_box(c, sx, st, sw, sh, CARD, None, 18)
    rounded_box(c, sx + 13, st + 13, 111, sh - 26, DARK, None, 12)
    c.setFillColor(white)
    c.setFont('Helvetica-Bold', 10)
    c.drawString(sx + 28, top_to_y(st + 43), 'AturCuan')
    menu = ['Dashboard', 'Transaksi', 'Marketplace', 'Laporan', 'Pengaturan']
    for i, item in enumerate(menu):
        top = st + 77 + i * 43
        if item == 'Marketplace':
            rounded_box(c, sx + 23, top - 10, 91, 29, HexColor('#1D4F42'), None, 8)
            text_color = white
        else:
            text_color = HexColor('#AFC3BE')
        c.setFillColor(text_color)
        c.setFont('Helvetica-Bold' if item == 'Marketplace' else 'Helvetica', 7.9)
        c.drawString(sx + 35, top_to_y(top + 8), item)

    mx = sx + 143
    paragraph(c, 'Marketplace', mx, st + 28, 220, 18, 22, INK, True)
    paragraph(c, 'TikTok Shop - periode terpilih', mx, st + 54, 220, 8.4, 11, MUTED)
    pill(c, 'TikTok Shop', sx + sw - 150, st + 29, GREEN_SOFT, GREEN_DARK)
    rounded_box(c, sx + sw - 150, st + 56, 109, 25, GREEN, None, 8)
    paragraph(c, 'Sinkronkan data', sx + sw - 139, st + 63, 89, 7.8, 10, white, True, 1)

    tabs = ['Ringkasan', 'Pesanan', 'Produk', 'Integrasi']
    tx = mx
    for tab in tabs:
        w = stringWidth(tab, 'Helvetica-Bold', 7.7) + 24
        if tab == 'Ringkasan':
            rounded_box(c, tx, st + 99, w, 24, GREEN_SOFT, None, 8)
            color = GREEN_DARK
        else:
            color = MUTED
        paragraph(c, tab, tx + 12, st + 106, w - 24, 7.7, 9, color, True, 1)
        tx += w + 7

    cards = [('Total penjualan', 'Rp 24.750.000'), ('Pesanan', '156'), ('Laba estimasi', 'Rp 6.280.000')]
    card_w = (sw - 143 - 42 - 16) / 3
    for i, (caption, value) in enumerate(cards):
        cx = mx + i * (card_w + 8)
        rounded_box(c, cx, st + 145, card_w, 78, HexColor('#F7FAF9'), LINE, 10)
        paragraph(c, caption, cx + 13, st + 159, card_w - 26, 7.5, 10, MUTED)
        paragraph(c, value, cx + 13, st + 180, card_w - 26, 10.8, 13, INK, True)

    rounded_box(c, mx, st + 239, 225, 140, HexColor('#F7FAF9'), LINE, 10)
    paragraph(c, 'Tren penjualan', mx + 14, st + 254, 140, 8.3, 10.5, INK, True)
    graph_x = mx + 19
    graph_y = st + 361
    line(c, graph_x, graph_y, graph_x + 183, graph_y, LINE)
    line(c, graph_x, graph_y, graph_x, st + 283, LINE)
    points = [(0, 54), (32, 41), (67, 62), (104, 36), (140, 68), (180, 26)]
    last = None
    for px, py in points:
        now = (graph_x + px, st + 284 + py)
        if last:
            line(c, last[0], last[1], now[0], now[1], GREEN, 2)
        c.setFillColor(GREEN)
        c.circle(now[0], top_to_y(now[1]), 2.7, fill=1, stroke=0)
        last = now

    table_x = mx + 238
    rounded_box(c, table_x, st + 239, sw - (table_x - sx) - 20, 140, HexColor('#F7FAF9'), LINE, 10)
    paragraph(c, 'Pesanan terbaru', table_x + 14, st + 254, 150, 8.3, 10.5, INK, True)
    for i in range(4):
        y = st + 281 + i * 21
        c.setFillColor(HexColor('#D8E0E6'))
        c.roundRect(table_x + 14, top_to_y(y + 8) - 5, 63, 5, 2, fill=1, stroke=0)
        c.setFillColor(HexColor('#E5EAEE'))
        c.roundRect(table_x + 92, top_to_y(y + 8) - 5, 80, 5, 2, fill=1, stroke=0)
        c.setFillColor(HexColor('#BCE8D7'))
        c.roundRect(table_x + 184, top_to_y(y + 8) - 5, 31, 5, 2, fill=1, stroke=0)

    callouts = [
        ('1', 'Navigasi tetap konsisten dengan modul AturCuan lain.'),
        ('2', 'Kontrol sinkronisasi dan status koneksi terlihat jelas.'),
        ('3', 'Ringkasan, pesanan, dan produk tersedia dalam tab yang terstruktur.'),
    ]
    cy = screen_top + 449
    for number, text in callouts:
        c.setFillColor(GREEN)
        c.circle(MARGIN_X + 10, top_to_y(cy + 6), 8, fill=1, stroke=0)
        c.setFillColor(white)
        c.setFont('Helvetica-Bold', 7.3)
        c.drawCentredString(MARGIN_X + 10, top_to_y(cy + 9), number)
        paragraph(c, text, MARGIN_X + 25, cy, PAGE_W - 2 * MARGIN_X - 25, 8.4, 11, MUTED)
        cy += 27
    c.showPage()


def draw_security(c):
    page_header(c, 'Keamanan dan Kontrol', 7)
    cards_top = section_title(
        c,
        '06 - KEAMANAN DAN KONTROL',
        'Koneksi toko diperlakukan sebagai data sensitif bisnis.',
        'Desain integrasi meminimalkan akses, memisahkan data per workspace, dan menyediakan jalur aman untuk mencabut koneksi toko.',
    )

    security_cards = [
        ('Persetujuan eksplisit', 'Koneksi dimulai oleh pengguna melalui OAuth TikTok Shop. Akses toko tidak dibuat tanpa tindakan pemilik toko.', '1'),
        ('Token terenkripsi', 'Kredensial toko disimpan di backend dalam bentuk terenkripsi menggunakan AES-256-GCM dan tidak dikirim ke browser.', '2'),
        ('State sekali pakai', 'State OAuth dibuat unik, dibatasi waktu, dan dikonsumsi satu kali untuk membantu mencegah callback yang tidak sah.', '3'),
        ('Webhook tervalidasi', 'Event webhook diverifikasi dengan signature dan diproses idempotent agar event yang sama tidak menghasilkan data ganda.', '4'),
        ('Akses per workspace', 'Data koneksi dan data hasil sinkronisasi dipisahkan berdasarkan workspace perusahaan pengguna.', '5'),
        ('Pencabutan koneksi', 'Pengguna dapat mencabut koneksi toko. Data koneksi dan data marketplace terkait dihapus dari workspace tersebut.', '6'),
    ]
    card_w = (PAGE_W - 2 * MARGIN_X - 16) / 2
    card_h = 112
    for i, (title, body, icon) in enumerate(security_cards):
        col = i % 2
        row = i // 2
        x = MARGIN_X + col * (card_w + 16)
        top = cards_top + row * (card_h + 15)
        rounded_box(c, x, top, card_w, card_h, CARD, None, 14)
        card_heading(c, title, x + 18, top + 18, card_w - 36, icon, GREEN_SOFT, GREEN_DARK)
        paragraph(c, body, x + 18, top + 52, card_w - 36, 8.55, 12.1, MUTED)

    access_top = cards_top + 393
    rounded_box(c, MARGIN_X, access_top, PAGE_W - 2 * MARGIN_X, 100, DARK, None, 14)
    label(c, 'BATAS AKSES PRODUK', MARGIN_X + 22, access_top + 26, HexColor('#8DE2C3'), 8)
    paragraph(c, 'AturCuan memanfaatkan data TikTok Shop untuk pelaporan dan analisis internal penjual. Sistem tidak ditujukan untuk menghubungi pembeli, melakukan perubahan listing, atau mengubah status pesanan TikTok Shop melalui alur ini.', MARGIN_X + 22, access_top + 46, PAGE_W - 2 * MARGIN_X - 44, 10, 14.5, white)

    paragraph(c, 'Kontak produk: support@aturcuan.com  |  https://aturcuan.com', MARGIN_X, access_top + 134, PAGE_W - 2 * MARGIN_X, 9.3, 13, MUTED, False, 1)
    c.showPage()


def build_pdf():
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    c = canvas.Canvas(str(OUTPUT), pagesize=A4, pageCompression=1)
    c.setTitle('Dokumen Desain Produk AturCuan - Integrasi TikTok Shop')
    c.setAuthor('AturCuan')
    c.setSubject('Desain produk, alur data, fitur utama, dan kasus penggunaan integrasi TikTok Shop')
    c.setCreator('AturCuan')
    draw_cover(c)
    draw_overview(c)
    draw_user_flow(c)
    draw_data_flow(c)
    draw_features(c)
    draw_interface_design(c)
    draw_security(c)
    c.save()
    print(OUTPUT)


if __name__ == '__main__':
    build_pdf()
