from base64 import b64decode
from dataclasses import dataclass
from functools import lru_cache
import gzip
from hashlib import sha256
from io import BytesIO
from itertools import groupby
from pathlib import Path
import re
from zipfile import ZipFile

from docx import Document
from docx.oxml.ns import qn
import pymupdf
import tiktoken

from .config import ServiceError

@lru_cache
def encoding() -> tiktoken.Encoding:
    asset = Path(__file__).parent / "assets" / "cl100k_base.tiktoken.gz"
    ranks = gzip.decompress(asset.read_bytes())
    if sha256(ranks).hexdigest() != "223921b76ee99bde995b7ff738513eef100fb51d18c93597a113bcffe865b2a7":
        raise RuntimeError("The bundled cl100k tokenizer data has an invalid checksum.")
    return tiktoken.Encoding(
        name="campuscare_cl100k_base",
        pat_str=r"""'(?i:[sdmt]|ll|ve|re)|[^\r\n\p{L}\p{N}]?+\p{L}++|\p{N}{1,3}+| ?[^\s\p{L}\p{N}]++[\r\n]*+|\s++$|\s*[\r\n]|\s+(?!\S)|\s""",
        mergeable_ranks={b64decode(token): int(rank) for token, rank in (line.split() for line in ranks.splitlines())},
        special_tokens={},
    )


@dataclass(frozen=True)
class Paragraph:
    text: str
    page: int | None = None
    heading: str | None = None


@dataclass(frozen=True)
class Chunk:
    text: str
    tokens: int
    page: int | None
    heading: str | None


def normalise(text: str) -> str:
    return re.sub(r"[ \t]+", " ", text.replace("\x00", "")).strip()


def extract(contents: bytes, mime: str) -> tuple[list[Paragraph], int | None]:
    try:
        if mime == "application/pdf":
            with pymupdf.open(stream=contents, filetype="pdf") as document:
                if document.is_encrypted:
                    raise ServiceError("DOCUMENT_TEXT", 422)
                if len(document) > 150:
                    raise ServiceError("DOCUMENT_LIMIT", 422)
                pages = len(document)
                paragraphs = [Paragraph(normalise(block[4]), page.number + 1) for page in document for block in page.get_text("blocks", sort=True) if block[6] == 0 and normalise(block[4])]
        elif mime.endswith("wordprocessingml.document"):
            with ZipFile(BytesIO(contents)) as archive:
                entries = archive.infolist()
                if len(entries) > 1500 or sum(item.file_size for item in entries) > 20_000_000:
                    raise ServiceError("DOCUMENT_LIMIT", 422)
            document = Document(BytesIO(contents))
            heading = None
            paragraphs = []
            for block in document.iter_inner_content():
                if hasattr(block, "paragraphs"):
                    continue
                if block._element.tag == qn("w:tbl"):
                    for row in block.rows:
                        text = " | ".join(normalise(cell.text) for cell in row.cells)
                        if text.strip(" |"):
                            paragraphs.append(Paragraph(text, heading=heading))
                    continue
                text = normalise(block.text)
                if not text:
                    continue
                if block.style and (block.style.name.startswith("Heading") or block.style.name == "Title"):
                    heading = text[:150]
                paragraphs.append(Paragraph(text, heading=heading))
            pages = None
        elif mime == "text/plain":
            paragraphs = []
            heading = None
            lines = contents.decode("utf-8-sig").replace("\r\n", "\n")
            for part in re.split(r"\n\s*\n", lines):
                text = normalise(part)
                if not text:
                    continue
                first = text.split("\n", 1)[0]
                match = re.match(r"^#{1,6}\s+(.+)", first)
                if match:
                    heading = match[1][:150]
                    text = text.replace(first, heading, 1)
                paragraphs.append(Paragraph(text, heading=heading))
            pages = None
        else:
            raise ServiceError("DOCUMENT_TEXT", 422)
    except ServiceError:
        raise
    except Exception as exc:
        raise ServiceError("DOCUMENT_TEXT", 422) from exc
    if not paragraphs:
        raise ServiceError("DOCUMENT_TEXT", 422)
    return paragraphs, pages


def encode(text: str) -> list[int]:
    return encoding().encode_ordinary(text)


def begins_word(token: int) -> bool:
    return encoding().decode_single_token_bytes(token)[:1].isspace()


def carry(tokens: list[int], overlap: int) -> list[int]:
    if not overlap:
        return []
    start = max(0, len(tokens) - overlap)
    for index in range(start, min(len(tokens), start + 8)):
        if begins_word(tokens[index]):
            return tokens[index:]
    return tokens[start:]


def fit(tokens: list[int], capacity: int) -> int:
    if len(tokens) <= capacity:
        return len(tokens)
    for index in range(capacity, max(0, capacity - 16), -1):
        if begins_word(tokens[index]):
            return index
    return capacity


def chunk(paragraphs: list[Paragraph], target: int, overlap: int, maximum: int) -> list[Chunk]:
    counts = sum(len(encode(p.text)) for p in paragraphs)
    if counts > maximum:
        raise ServiceError("DOCUMENT_LIMIT", 422)
    result = []

    def emit(tokens: list[int], page: int | None, heading: str | None):
        text = encoding().decode(tokens, errors="ignore").strip()
        if text:
            result.append(Chunk(text, len(encode(text)), page, heading))

    for (page, heading), group in groupby(paragraphs, key=lambda p: (p.page, p.heading)):
        current: list[int] = []
        for paragraph in group:
            tokens = encode(("\n\n" if current else "") + paragraph.text)
            if len(current) + len(tokens) > target and len(current) >= target * 0.6:
                emit(current, page, heading)
                current = carry(current, overlap)
            while tokens:
                cut = fit(tokens, target - len(current))
                current.extend(tokens[:cut])
                tokens = tokens[cut:]
                if tokens:
                    emit(current, page, heading)
                    current = carry(current, overlap)
        if current:
            emit(current, page, heading)
    return result
