import fitz  # PyMuPDF
import pytesseract
from PIL import Image
import io

# Only needed on Windows if Tesseract isn't on your PATH — adjust to your actual install path
pytesseract.pytesseract.tesseract_cmd = r"D:\Tesseract-OCR\tesseract.exe"
MIN_CHARS_PER_PAGE = 50


def page_needs_ocr(extracted_text: str) -> bool:
    return len(extracted_text.strip()) < MIN_CHARS_PER_PAGE


def render_page_to_image(file_path: str, page_number: int) -> Image.Image:
    doc = fitz.open(file_path)
    page = doc[page_number]
    pix = page.get_pixmap(dpi=200)
    image_bytes = pix.tobytes("png")
    doc.close()
    return Image.open(io.BytesIO(image_bytes))


def ocr_page_with_tesseract(image: Image.Image) -> str:
    return pytesseract.image_to_string(image)