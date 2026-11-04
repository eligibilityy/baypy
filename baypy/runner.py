"""Run Baypy files, import .bay modules, and the REPL."""

from __future__ import annotations

import code
import importlib.abc
import importlib.util
import linecache
import os
import sys
import traceback
import types

from .translator import to_python

SUFFIX = ".bay"


def compile_baypy(source: str, filename: str = "<baypy>"):
    # So tracebacks show the Baybayin lines
    if not os.path.exists(filename):
        linecache.cache[filename] = (len(source), None, source.splitlines(True), filename)
    return compile(to_python(source), filename, "exec")


def run_source(source: str, filename: str = "<baypy>", namespace: dict | None = None) -> dict:
    if namespace is None:
        namespace = {"__name__": "__main__", "__file__": filename, "__builtins__": __builtins__}
    exec(compile_baypy(source, filename), namespace)
    return namespace


def run_file(path: str) -> None:
    with open(path, encoding="utf-8") as f:
        source = f.read()
    path = os.path.abspath(path)
    sys.path.insert(0, os.path.dirname(path))
    main = types.ModuleType("__main__")
    main.__file__ = path
    sys.modules["__main__"] = main
    run_source(source, path, main.__dict__)


def format_error(exc: BaseException) -> str:
    here = os.path.dirname(os.path.abspath(__file__))
    te = traceback.TracebackException.from_exception(exc)
    te.stack = traceback.StackSummary.from_list(
        [f for f in te.stack if os.path.dirname(os.path.abspath(f.filename)) != here]
    )
    return "".join(te.format())


# Imports

class BaypyLoader(importlib.abc.SourceLoader):
    def __init__(self, fullname: str, path: str):
        self.fullname = fullname
        self.path = path

    def get_filename(self, fullname):
        return self.path

    def get_data(self, path):
        with open(path, "rb") as f:
            return f.read()

    def source_to_code(self, data, path, *, _optimize=-1):
        return compile(to_python(data.decode("utf-8")), path, "exec")


class BaypyFinder(importlib.abc.MetaPathFinder):
    def find_spec(self, fullname, path=None, target=None):
        name = fullname.rpartition(".")[2]
        for entry in path or sys.path:
            base = os.path.join(entry or os.getcwd(), name)
            for candidate, is_pkg in ((base + SUFFIX, False), (os.path.join(base, "__init__" + SUFFIX), True)):
                if os.path.isfile(candidate):
                    return importlib.util.spec_from_file_location(
                        fullname,
                        candidate,
                        loader=BaypyLoader(fullname, candidate),
                        submodule_search_locations=[base] if is_pkg else None,
                    )
        return None


def install_import_hook() -> None:
    # Appended last, so name.py still wins over name.bay
    if not any(isinstance(f, BaypyFinder) for f in sys.meta_path):
        sys.meta_path.append(BaypyFinder())


# REPL

class BaypyConsole(code.InteractiveConsole):
    def runsource(self, source, filename="<baypy>", symbol="single"):
        return super().runsource(to_python(source), filename, symbol)


def repl(banner: str) -> None:
    sys.ps1, sys.ps2 = "ᜊ> ", "ᜊ. "
    BaypyConsole(locals={"__name__": "__main__"}).interact(banner=banner, exitmsg="ᜉᜀᜎᜋ᜔! (paalam!)")
