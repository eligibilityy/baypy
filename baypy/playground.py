"""What the web playground runs inside Pyodide."""

from __future__ import annotations

import builtins
import random
import sys

from .runner import compile_baypy, format_error
from .translator import from_latin, to_python

FILENAME = "<ᜊᜌ᜔ᜉᜌ᜔>"


class NeedsInput(BaseException):
    pass


class _Gate:
    # Drops output once the program is waiting for input
    def __init__(self, stream):
        self.stream = stream
        self.open = True

    def write(self, text):
        if self.open:
            return self.stream.write(text)
        return len(text)

    def flush(self):
        if self.open:
            self.stream.flush()

    def __getattr__(self, name):
        return getattr(self.stream, name)


def run(source: str, answers=(), *, interactive: bool = False, seed=None) -> str:
    """Returns "ok", "error", or "input" (waiting for another answer).

    A browser can't pause Python for input, so the page reruns the
    program with each new answer, using the same seed every time.
    """
    queue = [str(a) for a in answers]
    out, err = _Gate(sys.stdout), _Gate(sys.stderr)

    def itanong(prompt=""):
        out.write(str(prompt))
        if not queue:
            if interactive:
                out.flush()
                out.open = err.open = False
                raise NeedsInput
            out.write("\n")
            raise EOFError("itanong() was called, but no input was given.")
        answer = queue.pop(0)
        out.write(answer + "\n")
        return answer

    if seed is not None:
        random.seed(seed)
    namespace = {"__name__": "__main__", "__builtins__": builtins, "input": itanong}
    saved = sys.stdout, sys.stderr
    sys.stdout, sys.stderr = out, err
    try:
        exec(compile_baypy(source, FILENAME), namespace)
    except NeedsInput:
        return "input"
    except SystemExit:
        pass
    except BaseException as exc:  # noqa: BLE001
        if not out.open:
            return "input"
        out.flush()
        err.write(format_error(exc))
        return "error"
    finally:
        out.flush()
        err.flush()
        sys.stdout, sys.stderr = saved
    return "ok" if out.open else "input"


__all__ = ["run", "to_python", "from_latin", "NeedsInput"]
