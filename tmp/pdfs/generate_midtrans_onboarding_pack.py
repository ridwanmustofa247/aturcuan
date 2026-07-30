from __future__ import annotations

from datetime import date
from pathlib import Path

from PIL import Image
from reportlab.lib.colors import Color, HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas


ROOT = Path(__file__).resolve().parents[2]
OUTPUT_DIR = ROOT / "output" / "pdf"
ASSET_DIR = OUTPUT_DIR / "assets"
LOGO = ROOT / "public" / "logo-aturcuan-wordmark.png"

CATALOG_PATH = OUTPUT_DIR / "Katalog-Layanan-AturCuan.pdf"
FLOW_PATH = OUTPUT_DIR / "Flow-Transaksi-Checkout-Midtrans-AturCuan.pdf"

PAGE_W, PAGE_H = A4
MARGIN = 42

NAVY = HexColor("#071A2D")
NAVY_2 = HexColor("#0D2B43")
TEAL = HexColor("#16B889")
TEAL_DARK = HexColor("#08795C")
MINT = HexColor("#E9F9F4")
BLUE = HexColor("#2381C4")
INK = HexColor("#18313F")
MUTED = HexColor("#607784")
LINE = HexColor("#D7E3E8")
SOFT = HexColor("#F4F8FA")
AMBER = HexColor("#F3B843")

pdfmetrics.registerFont(TTFont("Atur", r"C:\Windows\Fonts\arial.ttf"))
pdfmetrics.registerFont(TTFont("Atur-Bold", r"C:\Windows\Fonts\arialbd.ttf"))

MONTHS = {
    1: "Januari",
    2: "Februari",
    3: "Maret",
    4: "April",
    5: "Mei",
    6: "Juni",
    7: "Juli",
    8: "Agustus",
    9: "September",
    10: "Oktober",
    11: "November",
    12: "Desember",
}
TODAY = date.today()
DATE_LABEL = f"{TODAY.day} {MONTHS[TODAY.month]} {TODAY.year}"


def set_font(c: canvas.Canvas, size: float, bold: bool = False, color=INK) -> None:
    c.setFont("Atur-Bold" if bold else "Atur", size)
    c.setFillColor(color)


def wrap_lines(text: str, font: str, size: float, width: float) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ""
    for word in words:
        trial = word if not current else f"{current} {word}"
        if pdfmetrics.stringWidth(trial, font, size) <= width:
            current = trial
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def paragraph(
    c: canvas.Canvas,
    text: str,
    x: float,
    y: float,
    width: float,
    size: float = 10.5,
    leading: float = 15,
    color=INK,
    bold: bool = False,
) -> float:
    font = "Atur-Bold" if bold else "Atur"
    set_font(c, size, bold=bold, color=color)
    for line in wrap_lines(text, font, size, width):
        c.drawString(x, y, line)
        y -= leading
    return y


def bullet(
    c: canvas.Canvas,
    text: str,
    x: float,
    y: float,
    width: float,
    size: float = 10,
    leading: float = 14,
) -> float:
    c.setFillColor(TEAL)
    c.circle(x + 3, y + 3, 2.2, fill=1, stroke=0)
    return paragraph(c, text, x + 14, y, width - 14, size=size, leading=leading)


def draw_logo(c: canvas.Canvas, x: float = MARGIN, y: float = PAGE_H - 60) -> None:
    c.drawImage(
        str(LOGO),
        x,
        y - 6,
        width=126,
        height=45,
        preserveAspectRatio=True,
        mask="auto",
        anchor="w",
    )


def header(c: canvas.Canvas, section: str, page_no: int, total: int) -> None:
    draw_logo(c)
    set_font(c, 8.5, bold=True, color=TEAL_DARK)
    c.drawRightString(PAGE_W - MARGIN, PAGE_H - 34, section.upper())
    set_font(c, 8, color=MUTED)
    c.drawRightString(PAGE_W - MARGIN, PAGE_H - 48, f"{DATE_LABEL}  |  Halaman {page_no}/{total}")
    c.setStrokeColor(LINE)
    c.line(MARGIN, PAGE_H - 70, PAGE_W - MARGIN, PAGE_H - 70)


def footer(c: canvas.Canvas, note: str = "aturcuan.com | Dokumen onboarding Midtrans") -> None:
    c.setStrokeColor(LINE)
    c.line(MARGIN, 32, PAGE_W - MARGIN, 32)
    set_font(c, 8.2, color=MUTED)
    c.drawString(MARGIN, 18, note)


def title(c: canvas.Canvas, kicker: str, main: str, sub: str, y: float = PAGE_H - 112) -> float:
    set_font(c, 9, bold=True, color=TEAL_DARK)
    c.drawString(MARGIN, y, kicker.upper())
    y -= 30
    set_font(c, 24, bold=True, color=NAVY)
    for line in wrap_lines(main, "Atur-Bold", 24, PAGE_W - 2 * MARGIN):
        c.drawString(MARGIN, y, line)
        y -= 29
    y -= 4
    y = paragraph(c, sub, MARGIN, y, PAGE_W - 2 * MARGIN, size=11, leading=16, color=MUTED)
    return y


def rounded_box(
    c: canvas.Canvas,
    x: float,
    y: float,
    w: float,
    h: float,
    fill=SOFT,
    stroke=LINE,
    radius: float = 12,
) -> None:
    c.setFillColor(fill)
    c.setStrokeColor(stroke)
    c.roundRect(x, y, w, h, radius, fill=1, stroke=1)


def image_in_box(
    c: canvas.Canvas,
    path: Path,
    x: float,
    y: float,
    w: float,
    h: float,
    pad: float = 7,
) -> None:
    rounded_box(c, x, y, w, h, fill=white, stroke=LINE, radius=10)
    with Image.open(path) as im:
        iw, ih = im.size
    scale = min((w - 2 * pad) / iw, (h - 2 * pad) / ih)
    dw, dh = iw * scale, ih * scale
    c.drawImage(
        str(path),
        x + (w - dw) / 2,
        y + (h - dh) / 2,
        width=dw,
        height=dh,
        preserveAspectRatio=True,
        anchor="c",
    )


def draw_info_chip(c: canvas.Canvas, x: float, y: float, w: float, label: str, value: str) -> None:
    rounded_box(c, x, y, w, 54, fill=SOFT, stroke=Color(0, 0, 0, alpha=0), radius=10)
    set_font(c, 8, bold=True, color=TEAL_DARK)
    c.drawString(x + 12, y + 35, label.upper())
    set_font(c, 10.2, bold=True, color=INK)
    c.drawString(x + 12, y + 16, value)


def catalog_page_one(c: canvas.Canvas) -> None:
    header(c, "Katalog layanan", 1, 2)
    y = title(
        c,
        "Produk digital berbasis langganan",
        "Katalog Layanan AturCuan",
        "AturCuan adalah aplikasi web untuk pencatatan dan pengelolaan keuangan UMKM serta keuangan pribadi.",
    )

    chip_gap = 8
    chip_w = (PAGE_W - 2 * MARGIN - 3 * chip_gap) / 4
    chip_y = y - 64
    chips = [
        ("Website", "aturcuan.com"),
        ("Jenis produk", "SaaS"),
        ("Penyerahan", "Akses digital"),
        ("Model harga", "Langganan"),
    ]
    for idx, (label, value) in enumerate(chips):
        draw_info_chip(c, MARGIN + idx * (chip_w + chip_gap), chip_y, chip_w, label, value)

    y = chip_y - 26
    set_font(c, 12, bold=True, color=NAVY)
    c.drawString(MARGIN, y, "Tampilan katalog dan harga pada website")
    y -= 282
    image_in_box(
        c,
        ASSET_DIR / "01-katalog-harga-aturcuan.png",
        MARGIN,
        y,
        PAGE_W - 2 * MARGIN,
        264,
    )
    y -= 24
    y = paragraph(
        c,
        "Layanan yang dijual adalah akses fitur aplikasi AturCuan. Paket berbayar tersedia secara bulanan dan tahunan. Paket Free merupakan paket dasar tanpa transaksi pembayaran.",
        MARGIN,
        y,
        PAGE_W - 2 * MARGIN,
        size=10,
        leading=14,
        color=MUTED,
    )
    footer(c, "aturcuan.com | Screenshot katalog diambil dari website AturCuan")


def plan_card(
    c: canvas.Canvas,
    x: float,
    y: float,
    w: float,
    h: float,
    name: str,
    monthly: str,
    yearly: str,
    tagline: str,
    features: list[str],
    featured: bool = False,
) -> None:
    fill = MINT if featured else white
    stroke = TEAL if featured else LINE
    rounded_box(c, x, y, w, h, fill=fill, stroke=stroke, radius=14)
    set_font(c, 16, bold=True, color=NAVY)
    c.drawString(x + 16, y + h - 28, name)
    if featured:
        c.setFillColor(TEAL)
        c.roundRect(x + w - 82, y + h - 34, 67, 18, 9, fill=1, stroke=0)
        set_font(c, 7.5, bold=True, color=white)
        c.drawCentredString(x + w - 48.5, y + h - 28.5, "POPULER")

    ty = y + h - 50
    ty = paragraph(c, tagline, x + 16, ty, w - 32, size=8.8, leading=12, color=MUTED)
    ty -= 7
    set_font(c, 15, bold=True, color=TEAL_DARK)
    c.drawString(x + 16, ty, monthly)
    set_font(c, 8, color=MUTED)
    c.drawString(x + 16, ty - 15, f"Tahunan: {yearly}")
    ty -= 38
    for item in features:
        ty = bullet(c, item, x + 16, ty, w - 32, size=8.7, leading=12.3)
        ty -= 3


def catalog_page_two(c: canvas.Canvas) -> None:
    header(c, "Katalog layanan", 2, 2)
    y = title(
        c,
        "Paket berbayar",
        "Pilihan Langganan",
        "Harga berikut merupakan harga pelanggan untuk satu periode langganan. Harga tahunan setara 10 bulan dan memberi manfaat 12 bulan.",
    )

    card_y = y - 326
    gap = 10
    card_w = (PAGE_W - 2 * MARGIN - 2 * gap) / 3
    card_h = 315
    plan_card(
        c,
        MARGIN,
        card_y,
        card_w,
        card_h,
        "Starter",
        "Rp29.000/bulan",
        "Rp290.000/tahun",
        "Untuk pribadi dan usaha kecil yang membutuhkan kapasitas lebih longgar.",
        [
            "500 transaksi per bulan",
            "5 rekening dan 1 anggota",
            "10 kategori custom",
            "4 kantong alokasi",
            "Export laporan",
            "Periode dashboard custom",
        ],
    )
    plan_card(
        c,
        MARGIN + card_w + gap,
        card_y,
        card_w,
        card_h,
        "Pro",
        "Rp79.000/bulan",
        "Rp790.000/tahun",
        "Untuk UMKM aktif yang membutuhkan operasional dan laporan lebih lengkap.",
        [
            "Transaksi tanpa batas",
            "10 rekening dan 3 anggota",
            "Utang, piutang, invoice, dan gaji",
            "WhatsApp dan marketplace",
            "Export serta branding",
            "Trial 30 hari tersedia",
        ],
        featured=True,
    )
    plan_card(
        c,
        MARGIN + 2 * (card_w + gap),
        card_y,
        card_w,
        card_h,
        "Business",
        "Rp199.000/bulan",
        "Rp1.990.000/tahun",
        "Untuk pemilik beberapa usaha yang membutuhkan multi-workspace.",
        [
            "Semua fitur Pro",
            "Transaksi tanpa batas",
            "Rekening dan anggota tanpa batas",
            "Kategori dan alokasi tanpa batas",
            "Hingga 3 workspace",
            "Multi-toko dan dukungan prioritas",
        ],
    )

    info_y = card_y - 104
    rounded_box(c, MARGIN, info_y, PAGE_W - 2 * MARGIN, 84, fill=SOFT, stroke=LINE, radius=12)
    set_font(c, 10.5, bold=True, color=NAVY)
    c.drawString(MARGIN + 15, info_y + 61, "Sifat layanan")
    bullet_y = info_y + 42
    bullet_y = bullet(
        c,
        "Akses diberikan secara digital setelah pembayaran terverifikasi; tidak ada pengiriman barang fisik.",
        MARGIN + 15,
        bullet_y,
        PAGE_W - 2 * MARGIN - 30,
        size=9,
        leading=12,
    )
    bullet(
        c,
        "AturCuan adalah aplikasi pencatatan keuangan, bukan layanan pengiriman dana, remittance, dompet elektronik, atau penampungan dana pengguna.",
        MARGIN + 15,
        bullet_y - 3,
        PAGE_W - 2 * MARGIN - 30,
        size=9,
        leading=12,
    )
    footer(c)


def generate_catalog() -> None:
    c = canvas.Canvas(str(CATALOG_PATH), pagesize=A4)
    c.setTitle("Katalog Layanan AturCuan")
    c.setAuthor("AturCuan")
    catalog_page_one(c)
    c.showPage()
    catalog_page_two(c)
    c.save()


def draw_flow_step(
    c: canvas.Canvas,
    x: float,
    y: float,
    w: float,
    number: str,
    title_text: str,
    detail: str,
) -> None:
    rounded_box(c, x, y, w, 90, fill=SOFT, stroke=LINE, radius=12)
    c.setFillColor(TEAL)
    c.circle(x + 24, y + 63, 14, fill=1, stroke=0)
    set_font(c, 11, bold=True, color=white)
    c.drawCentredString(x + 24, y + 59, number)
    set_font(c, 10.5, bold=True, color=NAVY)
    c.drawString(x + 45, y + 64, title_text)
    paragraph(c, detail, x + 15, y + 43, w - 30, size=8.4, leading=11, color=MUTED)


def flow_cover(c: canvas.Canvas) -> None:
    header(c, "Flow transaksi", 1, 5)
    y = title(
        c,
        "Dokumen tambahan onboarding",
        "Flow Transaksi Checkout Midtrans",
        "Contoh alur end-to-end pelanggan membeli Paket Pro bulanan AturCuan senilai Rp79.000 menggunakan Midtrans Sandbox.",
    )

    c.setFillColor(NAVY)
    c.roundRect(MARGIN, y - 176, PAGE_W - 2 * MARGIN, 154, 18, fill=1, stroke=0)
    set_font(c, 12, bold=True, color=white)
    c.drawString(MARGIN + 22, y - 50, "Ringkasan alur")

    labels = [
        ("1", "Lihat layanan"),
        ("2", "Pilih paket"),
        ("3", "Checkout Midtrans"),
        ("4", "Aktivasi akses"),
    ]
    start_x = MARGIN + 22
    box_w = 102
    arrow_gap = 17
    step_y = y - 139
    for idx, (num, label) in enumerate(labels):
        x = start_x + idx * (box_w + arrow_gap)
        c.setFillColor(NAVY_2 if idx < 3 else TEAL_DARK)
        c.roundRect(x, step_y, box_w, 58, 11, fill=1, stroke=0)
        set_font(c, 9, bold=True, color=AMBER if idx < 3 else white)
        c.drawString(x + 10, step_y + 39, f"LANGKAH {num}")
        set_font(c, 9.2, bold=True, color=white)
        c.drawString(x + 10, step_y + 18, label)
        if idx < len(labels) - 1:
            set_font(c, 18, bold=True, color=TEAL)
            c.drawCentredString(x + box_w + arrow_gap / 2, step_y + 21, ">")

    y -= 214
    set_font(c, 12, bold=True, color=NAVY)
    c.drawString(MARGIN, y, "Proses end-to-end")
    y -= 24
    details = [
        "Pelanggan membuka aturcuan.com dan meninjau katalog serta harga paket langganan.",
        "Pelanggan mendaftar atau login, masuk ke menu Langganan & Billing, memilih paket dan periode, lalu menekan tombol pembayaran.",
        "Server AturCuan membuat transaksi Midtrans dengan order ID, nominal, data paket, dan identitas pelanggan. Midtrans Snap kemudian menampilkan pilihan pembayaran.",
        "Pelanggan memilih QRIS, virtual account, kartu, atau metode lain yang tersedia dan menyelesaikan pembayaran pada halaman Midtrans.",
        "Midtrans mengirim notifikasi pembayaran. AturCuan memvalidasi signature dan status settlement atau capture, lalu mengaktifkan paket pada workspace pelanggan.",
    ]
    for item in details:
        y = bullet(c, item, MARGIN, y, PAGE_W - 2 * MARGIN, size=9.6, leading=13)
        y -= 7

    rounded_box(c, MARGIN, y - 82, PAGE_W - 2 * MARGIN, 66, fill=MINT, stroke=TEAL, radius=11)
    set_font(c, 9.5, bold=True, color=TEAL_DARK)
    c.drawString(MARGIN + 15, y - 38, "PENTING")
    paragraph(
        c,
        "Midtrans hanya digunakan untuk menerima pembayaran langganan AturCuan. Fitur Transfer di aplikasi adalah pencatatan internal antar rekening pengguna dan tidak mengeksekusi perpindahan dana.",
        MARGIN + 76,
        y - 33,
        PAGE_W - 2 * MARGIN - 92,
        size=8.8,
        leading=12,
        color=INK,
    )
    footer(c)


def screenshot_step_page(
    c: canvas.Canvas,
    page_no: int,
    step_no: str,
    main_title: str,
    description: str,
    screenshot: Path,
    caption: str,
    note_title: str,
    note_text: str,
) -> None:
    header(c, "Flow transaksi", page_no, 5)
    y = title(c, f"Langkah {step_no}", main_title, description)
    image_y = y - 310
    image_in_box(c, screenshot, MARGIN, image_y, PAGE_W - 2 * MARGIN, 292)
    set_font(c, 8.5, color=MUTED)
    c.drawString(MARGIN + 4, image_y - 15, caption)
    note_y = image_y - 96
    rounded_box(c, MARGIN, note_y, PAGE_W - 2 * MARGIN, 64, fill=SOFT, stroke=LINE, radius=11)
    set_font(c, 9, bold=True, color=TEAL_DARK)
    c.drawString(MARGIN + 14, note_y + 43, note_title.upper())
    paragraph(
        c,
        note_text,
        MARGIN + 14,
        note_y + 26,
        PAGE_W - 2 * MARGIN - 28,
        size=8.8,
        leading=11.5,
        color=INK,
    )
    footer(c)


def flow_final_page(c: canvas.Canvas) -> None:
    header(c, "Flow transaksi", 5, 5)
    y = title(
        c,
        "Langkah 4",
        "Pelanggan Melakukan Pembayaran",
        "Contoh pembayaran dengan GoPay QRIS. QR code dan tombol pemeriksaan status ditampilkan langsung oleh Midtrans Sandbox.",
    )
    image_y = y - 310
    image_in_box(
        c,
        ASSET_DIR / "04-midtrans-pilih-qris.png",
        MARGIN,
        image_y,
        PAGE_W - 2 * MARGIN,
        292,
    )
    set_font(c, 8.5, color=MUTED)
    c.drawString(
        MARGIN + 4,
        image_y - 15,
        "Screenshot asli Midtrans Sandbox. Nama merchant pada QRIS mengikuti nama yang terdaftar pada akun Midtrans.",
    )

    note_y = image_y - 123
    rounded_box(c, MARGIN, note_y, PAGE_W - 2 * MARGIN, 92, fill=MINT, stroke=TEAL, radius=11)
    set_font(c, 10, bold=True, color=TEAL_DARK)
    c.drawString(MARGIN + 15, note_y + 69, "SETELAH PEMBAYARAN")
    post_items = [
        "Midtrans mengubah status transaksi dan mengirim notifikasi ke endpoint AturCuan.",
        "AturCuan memvalidasi signature, order ID, nominal, serta status settlement atau capture.",
        "Paket Pro diaktifkan pada workspace dan pelanggan menerima akses fitur digital.",
    ]
    py = note_y + 49
    for item in post_items:
        py = bullet(c, item, MARGIN + 15, py, PAGE_W - 2 * MARGIN - 30, size=8.7, leading=11.5)
        py -= 2
    footer(c)


def generate_flow() -> None:
    c = canvas.Canvas(str(FLOW_PATH), pagesize=A4)
    c.setTitle("Flow Transaksi Checkout Midtrans AturCuan")
    c.setAuthor("AturCuan")
    flow_cover(c)
    c.showPage()
    screenshot_step_page(
        c,
        2,
        "1",
        "Pelanggan Melihat Katalog",
        "Pelanggan membuka website AturCuan dan meninjau paket Free, Starter, Pro, serta Business beserta harga dan fitur.",
        ASSET_DIR / "01-katalog-harga-aturcuan.png",
        "Screenshot aktual halaman harga di aturcuan.com.",
        "Aksi pelanggan",
        "Pelanggan memilih paket berbayar yang sesuai. Dalam contoh ini pelanggan memilih Paket Pro bulanan Rp79.000.",
    )
    c.showPage()
    screenshot_step_page(
        c,
        3,
        "2",
        "Pelanggan Memilih Paket Pro",
        "Setelah login sebagai owner workspace, pelanggan membuka Langganan & Billing, memilih periode bulanan, lalu menekan Bayar Pro dengan Midtrans.",
        ASSET_DIR / "02-pilih-paket-midtrans.png",
        "Tampilan modul pemilihan paket yang disiapkan untuk integrasi Midtrans.",
        "Data pesanan",
        "Produk: AturCuan Pro Bulanan. Jumlah: 1. Total pembayaran: Rp79.000. Sistem membuat order ID unik dan token Midtrans Snap.",
    )
    c.showPage()
    screenshot_step_page(
        c,
        4,
        "3",
        "Midtrans Menampilkan Checkout",
        "Midtrans Snap menampilkan total Rp79.000 dan metode pembayaran yang tersedia, termasuk GoPay QRIS, virtual account, kartu, dan ShopeePay QRIS.",
        ASSET_DIR / "03-midtrans-ringkasan-pembayaran.png",
        "Screenshot asli Midtrans Sandbox. Order ID contoh: AC-DOCS-PRO-M-ms7e5f8u.",
        "Keamanan transaksi",
        "Pemilihan metode dan instruksi pembayaran berlangsung pada halaman checkout Midtrans. AturCuan tidak menyimpan data kartu atau kredensial pembayaran pelanggan.",
    )
    c.showPage()
    flow_final_page(c)
    c.save()


if __name__ == "__main__":
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    generate_catalog()
    generate_flow()
    print(CATALOG_PATH)
    print(FLOW_PATH)
