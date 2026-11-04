"""The Baypy words: (python name, Tagalog word, meaning)."""

from __future__ import annotations

from .transliterate import to_baybayin

# fmt: off
KEYWORDS = [
    # values
    ("True",     "tama",        "true / correct"),
    ("False",    "mali",        "false / wrong"),
    ("None",     "wala",        "nothing"),
    # logic
    ("and",      "at",          "and"),
    ("or",       "o",           "or"),
    ("not",      "hindi",       "not"),
    ("is",       "ay",          "is"),
    ("in",       "sa",          "in / at"),
    # control flow
    ("if",       "kung",        "if"),
    ("elif",     "kundi_kung",  "otherwise, if"),
    ("else",     "kundi",       "otherwise"),
    ("while",    "habang",      "while"),
    ("for",      "bawat",       "each"),
    ("break",    "itigil",      "stop"),
    ("continue", "ituloy",      "carry on"),
    ("pass",     "hayaan",      "let it be"),
    ("match",    "tugma",       "match"),
    ("case",     "kaso",        "case"),
    # functions & classes
    ("def",      "tukuyin",     "define"),
    ("return",   "ibalik",      "give back"),
    ("lambda",   "gawa",        "make"),
    ("yield",    "ibigay",      "hand over"),
    ("class",    "uri",         "kind / type"),
    ("global",   "pandaigdig",  "worldwide"),
    ("nonlocal", "di_lokal",    "not local"),
    ("del",      "burahin",     "erase"),
    ("assert",   "tiyakin",     "make sure"),
    ("async",    "sabay",       "at the same time"),
    ("await",    "hintayin",    "wait for"),
    # modules
    ("import",   "angkatin",    "import"),
    ("from",     "mula",        "from"),
    ("as",       "bilang",      "as"),
    # errors
    ("try",      "subukan",     "try"),
    ("except",   "saluhin",     "catch"),
    ("finally",  "sa_wakas",    "at last"),
    ("raise",    "ibato",       "throw"),
    ("with",     "kasama",      "together with"),
]

BUILTINS = [
    ("print",      "ipakita",       "show"),
    ("input",      "itanong",       "ask"),
    ("len",        "haba",          "length"),
    ("range",      "saklaw",        "span"),
    ("int",        "buo",           "whole (number)"),
    ("float",      "desimal",       "decimal"),
    ("str",        "teksto",        "text"),
    ("bool",       "lohika",        "logic"),
    ("list",       "listahan",      "list"),
    ("dict",       "diksiyonaryo",  "dictionary"),
    ("tuple",      "tupla",         "tuple"),
    ("set",        "pangkat",       "group"),
    ("sum",        "kabuuan",       "total"),
    ("max",        "pinakamalaki",  "biggest"),
    ("min",        "pinakamaliit",  "smallest"),
    ("abs",        "ganap",         "absolute"),
    ("round",      "bilugan",       "round off"),
    ("sorted",     "isaayos",       "put in order"),
    ("reversed",   "baligtad",      "upside down"),
    ("enumerate",  "bilangin",      "count off"),
    ("zip",        "pagtambalin",   "pair up"),
    ("map",        "imapa",         "map"),
    ("filter",     "salain",        "sift"),
    ("all",        "lahat",         "all"),
    ("any",        "alinman",       "any"),
    ("open",       "buksan",        "open"),
    ("type",       "tipo",          "type"),
    ("isinstance", "ay_uri",        "is a kind of"),
    ("super",      "magulang",      "parent"),
    ("self",       "sarili",        "self"),
    ("__init__",   "__simula__",    "beginning"),
    ("__str__",    "__teksto__",    "as text"),
    ("Exception",  "kamalian",      "error"),
]

METHODS = [
    ("append",   "idagdag",       "add"),
    ("remove",   "alisin",        "take out"),
    ("pop",      "hugutin",       "pull out"),
    ("insert",   "isingit",       "slip in"),
    ("sort",     "ayusin",        "arrange"),
    ("split",    "hatiin",        "split"),
    ("join",     "pagdugtungin",  "join together"),
    ("replace",  "palitan",       "replace"),
    ("strip",    "linisin",       "clean up"),
    ("upper",    "itaas",         "raise (upper case)"),
    ("lower",    "ibaba",         "lower (lower case)"),
    ("keys",     "mga_susi",      "keys"),
    ("values",   "mga_halaga",    "values"),
    ("items",    "mga_pares",     "pairs"),
    ("get",      "kunin",         "get"),
]
# fmt: on

ALL_WORDS = KEYWORDS + BUILTINS + METHODS


def build_tables():
    to_python: dict[str, str] = {}
    to_baybayin_tbl: dict[str, str] = {}
    rows = []
    for python_name, tagalog, meaning in ALL_WORDS:
        bay = to_baybayin(tagalog)
        to_python[bay] = python_name
        to_baybayin_tbl.setdefault(python_name, bay)
        rows.append((bay, tagalog, python_name, meaning))
    return to_python, to_baybayin_tbl, rows


TO_PYTHON, TO_BAYBAYIN, ROWS = build_tables()
