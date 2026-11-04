"""Translate between Baypy and Python."""

from __future__ import annotations

import builtins
import io
import keyword
import re
import sys
import tokenize

from .keywords import TO_BAYBAYIN, TO_PYTHON
from .transliterate import has_baybayin, to_baybayin

_PRE_312 = sys.version_info < (3, 12)
_PY_NAMES = set(keyword.kwlist) | set(getattr(keyword, "softkwlist", [])) | set(dir(builtins))


def _tokens(source: str):
    # Before 3.12 the tokenizer splits Baybayin names at the vowel marks,
    # so glue the touching pieces back together.
    pending = None
    try:
        for tok in tokenize.generate_tokens(io.StringIO(source).readline):
            mergeable = tok.type == tokenize.NAME or (
                tok.type == tokenize.ERRORTOKEN and ("a" + tok.string).isidentifier()
            )
            if pending is not None and mergeable and tok.start == pending.end:
                pending = pending._replace(string=pending.string + tok.string, end=tok.end)
                continue
            if pending is not None:
                yield pending
                pending = None
            if tok.type == tokenize.NAME:
                pending = tok
            else:
                yield tok
    except (tokenize.TokenError, IndentationError, SyntaxError):
        pass  # unfinished input; Python reports the real error later
    if pending is not None:
        yield pending


def _is_fstring(s: str) -> bool:
    return "f" in s[: len(s) - len(s.lstrip("rRbBuUfF"))].lower()


def _translate_fstring(s: str, table: dict[str, str]) -> str:
    out, i, depth, start = [], 0, 0, 0
    while i < len(s):
        ch = s[i]
        if depth == 0 and s.startswith("{{", i):
            out.append("{{")
            i += 2
            continue
        if ch == "{":
            if depth == 0:
                out.append("{")
                start = i + 1
            depth += 1
        elif ch == "}" and depth:
            depth -= 1
            if depth == 0:
                out.append(_translate(s[start:i], table))
                out.append("}")
        elif depth == 0:
            out.append(ch)
        i += 1
    return s if depth else "".join(out)


def _translate(source: str, table: dict[str, str]) -> str:
    lines = io.StringIO(source).readlines()
    edits = []
    for tok in _tokens(source):
        if tok.start[0] != tok.end[0]:
            continue
        if tok.type == tokenize.NAME and tok.string in table:
            edits.append((tok.start[0], tok.start[1], tok.end[1], table[tok.string]))
        elif _PRE_312 and tok.type == tokenize.STRING and _is_fstring(tok.string):
            new = _translate_fstring(tok.string, table)
            if new != tok.string:
                edits.append((tok.start[0], tok.start[1], tok.end[1], new))
    for row, c0, c1, new in sorted(edits, reverse=True):
        line = lines[row - 1]
        lines[row - 1] = line[:c0] + new + line[c1:]
    return "".join(lines)


def to_python(source: str) -> str:
    return _translate(source, TO_PYTHON)


def to_baypy(source: str) -> str:
    return _translate(source, TO_BAYBAYIN)


def from_latin(source: str) -> str:
    """Baypy typed in Latin letters -> Baypy in Baybayin.

    Module names stay in Latin (`math.sqrt`), and so do escapes,
    %-codes and f-string format specs inside strings.
    """
    lines = io.StringIO(source).readlines()
    edits = []
    keep_latin: set[str] = set()
    prev = None
    chain_kept = False
    after_import = False

    for tok in _tokens(source):
        if tok.type in (tokenize.NL, tokenize.COMMENT, tokenize.INDENT, tokenize.DEDENT):
            continue
        if tok.type == tokenize.NEWLINE:
            after_import = chain_kept = False
            prev = None
            continue
        new = None
        if tok.type == tokenize.NAME:
            word = tok.string
            meaning = TO_PYTHON.get(word if has_baybayin(word) else to_baybayin(word), word)
            if meaning in ("import", "from"):
                after_import = True
            if has_baybayin(word):
                chain_kept = False
            elif prev is not None and prev.string == "." and chain_kept:
                pass
            elif after_import and meaning not in ("import", "from", "as"):
                keep_latin.add(word)
                chain_kept = True
            elif word in keep_latin:
                chain_kept = True
            elif prev is not None and prev.type == tokenize.OP and prev.string == "!":
                pass  # {x!r}
            elif word in TO_BAYBAYIN:
                new = TO_BAYBAYIN[word]
                chain_kept = False
            elif word in _PY_NAMES:
                chain_kept = True
            else:
                new = to_baybayin(word)
                chain_kept = False
        else:
            if not (tok.type == tokenize.OP and tok.string == "."):
                chain_kept = False
            if tok.type == tokenize.STRING:
                new = _latin_string(tok.string)
            elif getattr(tokenize, "FSTRING_MIDDLE", None) == tok.type:
                is_spec = prev is not None and prev.type == tokenize.OP and prev.string == ":"
                # 3.12 gives wrong columns for pieces with {{ or }}
                if not is_spec and "{" not in tok.string and "}" not in tok.string:
                    new = _latin_text(tok.string)
        if new is not None and new != tok.string:
            edits.append((tok.start, tok.end, new))
        prev = tok

    for (r0, c0), (r1, c1), new in sorted(edits, reverse=True):
        if r0 == r1:
            line = lines[r0 - 1]
            lines[r0 - 1] = line[:c0] + new + line[c1:]
        else:
            lines[r0 - 1 : r1] = [lines[r0 - 1][:c0] + new + lines[r1 - 1][c1:]]
    return "".join(lines)


def _latin_string(s: str) -> str:
    body_start = len(s) - len(s.lstrip("rRbBuUfF"))
    prefix = s[:body_start].lower()
    if "b" in prefix:
        return s
    if "f" in prefix:
        if not _PRE_312:
            return s  # 3.12+ tokenizes f-strings into pieces
        return s[:body_start] + _latin_fstring_body(s[body_start:])
    return s[:body_start] + _latin_text(s[body_start:])


def _latin_fstring_body(s: str) -> str:
    out, i, depth, start, text_start = [], 0, 0, 0, 0
    while i < len(s):
        ch = s[i]
        if depth == 0 and (s.startswith("{{", i) or s.startswith("}}", i)):
            i += 2
            continue
        if ch == "{":
            if depth == 0:
                out.append(_latin_text(s[text_start:i]))
                start = i
            depth += 1
        elif ch == "}" and depth:
            depth -= 1
            if depth == 0:
                expr, sep, spec = s[start + 1 : i].partition(":")
                conv = re.search(r"![rsa]$", expr)
                if conv:
                    expr, conv = expr[: conv.start()], conv.group(0)
                out.append("{" + from_latin(expr).strip() + (conv or "") + sep + spec + "}")
                text_start = i + 1
        i += 1
    if depth:
        return s
    out.append(_latin_text(s[text_start:]))
    return "".join(out)


def _latin_text(text: str) -> str:
    out = []
    i = 0
    while i < len(text):
        ch = text[i]
        if ch == "\\" and i + 1 < len(text):
            j = i + 2
            if text[i + 1] in "uUx":
                while j < len(text) and text[j] in "0123456789abcdefABCDEF":
                    j += 1
            elif text[i + 1] == "N" and j < len(text) and text[j] == "{":
                j = text.find("}", j) + 1 or len(text)
            out.append(text[i:j])
            i = j
            continue
        if ch == "%" and i + 1 < len(text):
            j = i + 1
            while j < len(text) and text[j] in "0123456789.-+ #":
                j += 1
            out.append(text[i : j + 1])
            i = j + 1
            continue
        j = i
        while j < len(text) and text[j] not in "\\%":
            j += 1
        out.append(to_baybayin(text[i:j]))
        i = j
    return "".join(out)
