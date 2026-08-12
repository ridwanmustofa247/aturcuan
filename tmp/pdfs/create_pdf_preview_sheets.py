from pathlib import Path

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'tmp' / 'pdfs' / 'aturcuan-product-design-render-v3'
DESTINATION = ROOT / 'tmp' / 'pdfs' / 'preview-sheets-v3'


def build_sheet(name: str, pages: list[int], columns: int) -> None:
    thumbnail_width = 420
    gutter = 20
    label_height = 26
    images = []
    for page in pages:
        image = Image.open(SOURCE / f'page-{page}.png').convert('RGB')
        height = round(image.height * thumbnail_width / image.width)
        image = image.resize((thumbnail_width, height), Image.Resampling.LANCZOS)
        images.append((page, image))

    rows = (len(images) + columns - 1) // columns
    max_height = max(image.height for _, image in images)
    width = columns * thumbnail_width + (columns + 1) * gutter
    height = rows * (max_height + label_height) + (rows + 1) * gutter
    sheet = Image.new('RGB', (width, height), '#e9edf0')
    draw = ImageDraw.Draw(sheet)

    for index, (page, image) in enumerate(images):
        row = index // columns
        column = index % columns
        x = gutter + column * (thumbnail_width + gutter)
        y = gutter + row * (max_height + label_height + gutter)
        sheet.paste(image, (x, y))
        draw.text((x, y + max_height + 6), f'Halaman {page}', fill='#334155')

    DESTINATION.mkdir(parents=True, exist_ok=True)
    sheet.save(DESTINATION / name, 'JPEG', quality=80, optimize=True)


def build_header_sheet(name: str, pages: list[int]) -> None:
    crop_top = 180
    crop_bottom = 640
    preview_width = 1100
    gutter = 20
    label_height = 28
    images = []
    for page in pages:
        image = Image.open(SOURCE / f'page-{page}.png').convert('RGB')
        image = image.crop((0, crop_top, image.width, crop_bottom))
        height = round(image.height * preview_width / image.width)
        image = image.resize((preview_width, height), Image.Resampling.LANCZOS)
        images.append((page, image))

    width = preview_width + 2 * gutter
    row_height = images[0][1].height + label_height + gutter
    height = len(images) * row_height + gutter
    sheet = Image.new('RGB', (width, height), '#e9edf0')
    draw = ImageDraw.Draw(sheet)
    for index, (page, image) in enumerate(images):
        x = gutter
        y = gutter + index * row_height
        sheet.paste(image, (x, y))
        draw.text((x, y + image.height + 6), f'Halaman {page}', fill='#334155')

    DESTINATION.mkdir(parents=True, exist_ok=True)
    sheet.save(DESTINATION / name, 'JPEG', quality=88, optimize=True)


def build_page_preview(name: str, page: int) -> None:
    preview_width = 1000
    image = Image.open(SOURCE / f'page-{page}.png').convert('RGB')
    height = round(image.height * preview_width / image.width)
    image = image.resize((preview_width, height), Image.Resampling.LANCZOS)
    DESTINATION.mkdir(parents=True, exist_ok=True)
    image.save(DESTINATION / name, 'JPEG', quality=88, optimize=True)


if __name__ == '__main__':
    build_sheet('review-all.jpg', [1, 2, 3, 4, 5, 6, 7], 3)
    build_header_sheet('headers-2-4.jpg', [2, 3, 4])
    build_header_sheet('headers-5-7.jpg', [5, 6, 7])
    build_page_preview('page-4-full.jpg', 4)
    build_page_preview('page-7-full.jpg', 7)
