"""Latin letters to Baybayin."""

from __future__ import annotations

import re

VIRAMA = "᜔"

INDEPENDENT_VOWELS = {
    "a": "ᜀ",
    "e": "ᜁ",
    "i": "ᜁ",
    "o": "ᜂ",
    "u": "ᜂ",
}

VOWEL_SIGNS = {
    "a": "",
    "e": "ᜒ",
    "i": "ᜒ",
    "o": "ᜓ",
    "u": "ᜓ",
}

CONSONANTS = {
    "ng": "ᜅ",
    "k": "ᜃ",
    "g": "ᜄ",
    "t": "ᜆ",
    "d": "ᜇ",
    "n": "ᜈ",
    "p": "ᜉ",
    "b": "ᜊ",
    "m": "ᜋ",
    "y": "ᜌ",
    "r": "ᜍ",
    "l": "ᜎ",
    "w": "ᜏ",
    "s": "ᜐ",
    "h": "ᜑ",
}

# Letters Baybayin doesn't have
FOREIGN = [
    ("ch", "ts"),
    ("ñ", "ny"),
    ("c", "k"),
    ("f", "p"),
    ("v", "b"),
    ("j", "dy"),
    ("z", "s"),
    ("q", "k"),
    ("x", "ks"),
]

SPECIAL = {
    "mga": "manga",
}

BAYBAYIN_RANGE = re.compile("[ᜀ-ᜟ]")
LATIN_LETTERS = re.compile(r"[A-Za-zÑñ]+")


def _fold(word: str) -> str:
    word = word.lower()
    word = SPECIAL.get(word, word)
    for old, new in FOREIGN:
        word = word.replace(old, new)
    return word


def to_baybayin(text: str) -> str:
    return LATIN_LETTERS.sub(lambda m: _word(m.group(0)), text)


def _word(word: str) -> str:
    w = _fold(word)
    out = []
    i = 0
    while i < len(w):
        ch = w[i]
        if w.startswith("ng", i):
            cons, i = CONSONANTS["ng"], i + 2
        elif ch in CONSONANTS:
            cons, i = CONSONANTS[ch], i + 1
        else:
            out.append(INDEPENDENT_VOWELS.get(ch, ch))
            i += 1
            continue

        if i < len(w) and w[i] in VOWEL_SIGNS:
            out.append(cons + VOWEL_SIGNS[w[i]])
            i += 1
        else:
            out.append(cons + VIRAMA)
    return "".join(out)


def has_baybayin(text: str) -> bool:
    return bool(BAYBAYIN_RANGE.search(text))
