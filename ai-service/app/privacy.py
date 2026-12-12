import re

EMAIL = re.compile(r"(?<![\w.])[\w.+-]+@[\w.-]+\.[a-z]{2,}(?![\w.])", re.IGNORECASE)
SECRET = re.compile(r"\b(password|passcode|student\s+id)\s*[:=]\s*[^\s,;]+", re.IGNORECASE)


def redact(text: str) -> str:
    text = EMAIL.sub("[email removed]", text)
    return SECRET.sub(lambda match: match[1] + " [removed]", text)
