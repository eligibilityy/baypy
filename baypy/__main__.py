"""The `baypy` command."""

from __future__ import annotations

import argparse
import sys

from . import __version__
from .keywords import ROWS
from .runner import format_error, install_import_hook, repl, run_file
from .translator import from_latin, to_baypy, to_python
from .transliterate import to_baybayin

BANNER = f"""ᜊᜌ᜔ᜉᜌ᜔ (Baypy) {__version__} on Python {sys.version.split()[0]}
Type Baypy code. Try: ᜁᜉᜃᜒᜆ("ᜃᜓᜋᜓᜐ᜔ᜆ")    Exit with Ctrl+Z / Ctrl+D."""


def _read(path: str) -> str:
    if path == "-":
        return sys.stdin.read()
    with open(path, encoding="utf-8") as f:
        return f.read()


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure") and (stream.encoding or "").lower() not in ("utf-8", "utf8"):
            stream.reconfigure(encoding="utf-8")

    p = argparse.ArgumentParser(
        prog="baypy",
        description="Run Python written in Baybayin. With no file, opens the interactive prompt.",
    )
    p.add_argument("file", nargs="?", help="a .bay file to run ('-' reads stdin)")
    p.add_argument("script_args", nargs=argparse.REMAINDER, help=argparse.SUPPRESS)
    g = p.add_mutually_exclusive_group()
    g.add_argument("-p", "--python", action="store_true", help="print the Python translation instead of running")
    g.add_argument("-r", "--reverse", action="store_true", help="translate a Python file into Baypy")
    g.add_argument("-l", "--from-latin", action="store_true", help="convert Baypy typed in Latin letters into Baybayin")
    g.add_argument("-t", "--transliterate", metavar="TEXT", help="show TEXT in Baybayin and exit")
    g.add_argument("-k", "--keywords", action="store_true", help="list every Baypy word")
    p.add_argument("--version", action="version", version=f"baypy {__version__}")
    args = p.parse_args(argv)

    if args.transliterate is not None:
        print(to_baybayin(args.transliterate))
        return 0
    if args.keywords:
        width = max(len(r[1]) for r in ROWS)
        for bay, latin, python_name, meaning in ROWS:
            print(f"{bay}\t{latin:<{width}}  {python_name:<12} {meaning}")
        return 0

    if args.file is None:
        if args.python or args.reverse or args.from_latin:
            p.error("this option needs a file (or '-' for stdin)")
        install_import_hook()
        repl(BANNER)
        return 0

    if args.python:
        sys.stdout.write(to_python(_read(args.file)))
        return 0
    if args.reverse:
        sys.stdout.write(to_baypy(_read(args.file)))
        return 0
    if args.from_latin:
        sys.stdout.write(from_latin(_read(args.file)))
        return 0

    install_import_hook()
    sys.argv = [args.file, *args.script_args]
    try:
        run_file(args.file)
    except SystemExit:
        raise
    except BaseException as exc:  # noqa: BLE001
        sys.stderr.write(format_error(exc))
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
