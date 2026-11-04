"""Run with:  python -m unittest discover -s tests"""

import contextlib
import io
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import baypy  # noqa: E402
from baypy.keywords import ROWS, TO_PYTHON  # noqa: E402

EXAMPLES = ROOT / "examples"


def run_and_capture(source: str, stdin: str = "") -> str:
    out = io.StringIO()
    old_stdin = sys.stdin
    sys.stdin = io.StringIO(stdin)
    try:
        with contextlib.redirect_stdout(out):
            baypy.run_source(source)
    finally:
        sys.stdin = old_stdin
    return out.getvalue()


class Transliteration(unittest.TestCase):
    def test_syllables(self):
        cases = {
            "ka": "ᜃ",
            "ki": "ᜃᜒ",
            "ke": "ᜃᜒ",
            "ku": "ᜃᜓ",
            "ko": "ᜃᜓ",
            "k": "ᜃ᜔",
            "kung": "ᜃᜓᜅ᜔",
            "a": "ᜀ",
            "ibalik": "ᜁᜊᜎᜒᜃ᜔",
            "mga": "ᜋᜅ",
            "kumusta": "ᜃᜓᜋᜓᜐ᜔ᜆ",
        }
        for latin, bay in cases.items():
            self.assertEqual(baypy.to_baybayin(latin), bay, latin)

    def test_non_letters_pass_through(self):
        self.assertEqual(baypy.to_baybayin("sa_wakas 42!"), "ᜐ_ᜏᜃᜐ᜔ 42!")


class Vocabulary(unittest.TestCase):
    def test_no_two_words_share_a_spelling(self):
        counts = Counter(bay for bay, *_ in ROWS)
        clashes = {bay: [r[1] for r in ROWS if r[0] == bay] for bay, n in counts.items() if n > 1}
        self.assertEqual(clashes, {}, "these words look identical in Baybayin")

    def test_every_word_is_a_python_identifier(self):
        for bay, latin, *_ in ROWS:
            self.assertTrue(bay.isidentifier(), latin)


class Translation(unittest.TestCase):
    def test_keywords(self):
        src = "ᜃᜓᜅ᜔ ᜆᜋ:\n    ᜁᜉᜃᜒᜆ(ᜏᜎ)\n"
        self.assertEqual(baypy.to_python(src), "if True:\n    print(None)\n")

    def test_strings_and_comments_untouched(self):
        src = 'ᜁᜉᜃᜒᜆ("ᜃᜓᜅ᜔ ᜆᜋ")  # ᜃᜓᜅ᜔\n'
        self.assertEqual(baypy.to_python(src), 'print("ᜃᜓᜅ᜔ ᜆᜋ")  # ᜃᜓᜅ᜔\n')

    def test_fstring_expressions(self):
        # not ᜐ: that's "sa" (in)
        src = 'ᜀ = [1, 2]\nᜁᜉᜃᜒᜆ(f"{ᜑᜊ(ᜀ)} {{ᜑᜊ}}")\n'
        self.assertIn('print(f"{len(ᜀ)} {{ᜑᜊ}}")', baypy.to_python(src))

    def test_line_numbers_preserved(self):
        for path in EXAMPLES.glob("*.bay"):
            src = path.read_text(encoding="utf-8")
            self.assertEqual(src.count("\n"), baypy.to_python(src).count("\n"), path.name)

    def test_reverse_round_trip(self):
        for path in EXAMPLES.glob("*.bay"):
            src = path.read_text(encoding="utf-8")
            self.assertEqual(baypy.to_baypy(baypy.to_python(src)), src, path.name)

    def test_unfinished_input_does_not_crash(self):
        self.assertEqual(baypy.to_python("ᜁᜉᜃᜒᜆ(ᜆᜋ,"), "print(True,")


class FromLatin(unittest.TestCase):
    def test_basic(self):
        out = baypy.from_latin('kung tama:\n    ipakita("oo")\n')
        self.assertEqual(out, 'ᜃᜓᜅ᜔ ᜆᜋ:\n    ᜁᜉᜃᜒᜆ("ᜂᜂ")\n')

    def test_python_names_become_baypy_words(self):
        self.assertEqual(baypy.from_latin("print(len(x))"), "ᜁᜉᜃᜒᜆ(ᜑᜊ(ᜃ᜔ᜐ᜔))")

    def test_modules_stay_latin(self):
        out = baypy.from_latin("angkatin math\nipakita(math.sqrt(4))\n")
        self.assertEqual(out, "ᜀᜅ᜔ᜃᜆᜒᜈ᜔ math\nᜁᜉᜃᜒᜆ(math.sqrt(4))\n")

    def test_string_codes_survive(self):
        out = baypy.from_latin('ipakita("%d ulit\\n" % 3, f"{tama!r} {3.14159:.2f}")\n')
        self.assertIn('"%d ᜂᜎᜒᜆ᜔\\n"', out)
        self.assertIn("!r}", out)
        self.assertIn(":.2f}", out)
        self.assertEqual(run_and_capture(out), "3 ᜂᜎᜒᜆ᜔\n True 3.14\n")


class Running(unittest.TestCase):
    def example(self, name, stdin=""):
        return run_and_capture((EXAMPLES / name).read_text(encoding="utf-8"), stdin)

    def test_hello(self):
        self.assertIn("ᜃᜓᜋᜓᜐ᜔ᜆ, ᜋᜓᜈ᜔ᜇᜓ!", self.example("01_kumusta.bay", "Maria\n"))

    def test_functions_and_loops(self):
        out = self.example("02_bati.bay").splitlines()
        self.assertEqual(out, [f"{n} ᜃᜓᜋᜓᜐ᜔ᜆ, ᜋᜓᜈ᜔ᜇᜓ" for n in (1, 2, 3)])

    def test_multiplication_table(self):
        rows = self.example("03_pagpaparami.bay").splitlines()
        self.assertEqual(len(rows), 9)
        self.assertEqual(rows[-1].split(), [str(9 * n) for n in range(1, 10)])

    def test_friends_list(self):
        out = self.example("04_mga_kaibigan.bay")
        self.assertIn("5. ᜁᜋᜒᜎᜒᜂ", out)  # 5. Emilio
        self.assertIn("1 -> ᜀᜈ᜔ᜇ᜔ᜍᜒᜐ᜔", out)  # sorted: Andres first

    def test_drink_stand(self):
        out = self.example("05_palamig.bay")
        self.assertEqual(out.count(" + "), 9)  # 3 drinks x 3 sinkers
        self.assertIn("ᜊᜓᜃᜓ + ᜐᜄᜓ: ₱30", out)  # buko + sago
        self.assertIn(": 25 ᜉᜒᜐᜓ", out)  # cheapest: 20 + 5

    def test_classes(self):
        self.assertIn("ᜊᜈ᜔ᜆᜌ᜔: ᜀᜏ᜔ ᜀᜏ᜔!", self.example("06_hayop.bay"))

    def test_errors(self):
        self.assertIn("ᜀᜌ᜔!", self.example("07_subukan.bay"))

    def test_traceback_shows_baybayin_line(self):
        try:
            baypy.run_source("ᜀ = 1\nᜁᜉᜃᜒᜆ(ᜀ / 0)\n", "<test>")
        except ZeroDivisionError as exc:
            text = baypy.format_error(exc)
        self.assertIn('File "<test>", line 2', text)
        self.assertIn("ᜁᜉᜃᜒᜆ(ᜀ / 0)", text)
        self.assertNotIn("runner.py", text)

    def test_import_bay_module(self):
        baypy.install_import_hook()
        with tempfile.TemporaryDirectory() as tmp:
            Path(tmp, "ᜃᜒᜎᜒᜃ᜔.bay").write_text("ᜆᜓᜃᜓᜌᜒᜈ᜔ ᜇᜓᜎᜒ(ᜈ᜔):\n    ᜁᜊᜎᜒᜃ᜔ ᜈ᜔ * 2\n", encoding="utf-8")
            sys.path.insert(0, tmp)
            try:
                out = run_and_capture("ᜀᜅ᜔ᜃᜆᜒᜈ᜔ ᜃᜒᜎᜒᜃ᜔\nᜁᜉᜃᜒᜆ(ᜃᜒᜎᜒᜃ᜔.ᜇᜓᜎᜒ(21))\n")
            finally:
                sys.path.remove(tmp)
                sys.modules.pop("ᜃᜒᜎᜒᜃ᜔", None)
        self.assertEqual(out, "42\n")


class Playground(unittest.TestCase):
    def run_playground(self, source, answers=(), **kw):
        from baypy import playground

        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            status = playground.run(source, answers, **kw)
        return status, out.getvalue(), err.getvalue()

    def test_answers_feed_itanong(self):
        status, out, _ = self.run_playground((EXAMPLES / "01_kumusta.bay").read_text(encoding="utf-8"), ["Maria"])
        self.assertEqual(status, "ok")
        self.assertIn("? Maria\n", out)
        self.assertIn("Maria!", out)

    def test_interactive_replay(self):
        src = (EXAMPLES / "08_hulaan.bay").read_text(encoding="utf-8")
        answers, shown = [], ""
        for guess in range(1, 21):
            status, out, err = self.run_playground(src, answers, interactive=True, seed=1234)
            self.assertTrue(out.startswith(shown), "replay changed earlier output")
            if status == "ok":
                break
            self.assertEqual(status, "input", err)
            self.assertTrue(out.endswith(": "), "should stop right after the prompt")
            answers.append(str(guess))
            shown = out + str(guess) + "\n"
        self.assertEqual(status, "ok")
        self.assertIn("ᜆᜋ ᜃ!", out)

    def test_finally_blocks_stay_quiet_while_waiting(self):
        src = 'ᜐᜓᜊᜓᜃᜈ᜔:\n    ᜁᜆᜈᜓᜅ᜔("? ")\nᜐ_ᜏᜃᜐ᜔:\n    ᜁᜉᜃᜒᜆ("ᜊᜌ᜔")\n'
        status, out, _ = self.run_playground(src, interactive=True)
        self.assertEqual((status, out), ("input", "? "))

    def test_bare_except_cannot_hide_waiting(self):
        src = "ᜐᜓᜊᜓᜃᜈ᜔:\n    ᜁᜆᜈᜓᜅ᜔()\nᜐᜎᜓᜑᜒᜈ᜔:\n    ᜑᜌᜀᜈ᜔\n"
        self.assertEqual(self.run_playground(src, interactive=True)[0], "input")

    def test_running_out_of_answers_without_interactive(self):
        status, _, err = self.run_playground("ᜁᜆᜈᜓᜅ᜔()\n")
        self.assertEqual(status, "error")
        self.assertIn("EOFError", err)

    def test_errors_point_at_the_baybayin_line(self):
        status, _, err = self.run_playground("ᜀ = 1\nᜁᜉᜃᜒᜆ(ᜀ / 0)\n")
        self.assertEqual(status, "error")
        self.assertIn("line 2", err)
        self.assertIn("ᜁᜉᜃᜒᜆ(ᜀ / 0)", err)
        self.assertNotIn("playground.py", err)


@unittest.skipUnless(shutil.which("node"), "Node.js not installed")
class WebTransliteration(unittest.TestCase):
    def test_js_matches_python(self):
        sys.path.insert(0, str(ROOT / "scripts"))
        import build_web

        data = build_web.bundle()
        samples = [w["latin"] for w in data["words"]] + [
            "kumusta mundo", "Ñino", "jeep", "cheque", "xylophone", "Quezon", "mga bata", "ng", "fazvq", "x1_y2",
        ]
        harness = (
            "const t = require(process.argv[1]);"
            "let s = ''; process.stdin.on('data', d => s += d).on('end', () => {"
            "  const {spelling, samples} = JSON.parse(s); const f = t.make(spelling);"
            "  process.stdout.write(JSON.stringify(samples.map(f))); });"
        )
        proc = subprocess.run(
            ["node", "-e", harness, str(ROOT / "web" / "translit.js")],
            input=json.dumps({"spelling": data["spelling"], "samples": samples}),
            capture_output=True, text=True, encoding="utf-8", check=True,
        )
        self.assertEqual(json.loads(proc.stdout), [baypy.to_baybayin(s) for s in samples])

    def test_highlighting_keeps_every_character(self):
        sys.path.insert(0, str(ROOT / "scripts"))
        import build_web

        data = build_web.bundle()
        texts = [e["code"] for e in data["examples"]]
        texts += [baypy.to_python(t) for t in texts]
        texts += ['x = "unterminated\nᜁᜉᜃᜒᜆ(\'\'\'open', "a <b> & c # <i>", ""]
        harness = (
            "const h = require(process.argv[1]);"
            "let s = ''; process.stdin.on('data', d => s += d).on('end', () => {"
            "  const {words, texts} = JSON.parse(s); const H = h.fromWords(words);"
            "  const plain = (html) => html.replace(/<[^>]+>/g, '')"
            "    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');"
            "  process.stdout.write(JSON.stringify(texts.map(t => [plain(H.baypy(t)), plain(H.python(t))])));"
            "});"
        )
        proc = subprocess.run(
            ["node", "-e", harness, str(ROOT / "web" / "highlight.js")],
            input=json.dumps({"words": data["words"], "texts": texts}),
            capture_output=True, text=True, encoding="utf-8", check=True,
        )
        for text, (bay, py) in zip(texts, json.loads(proc.stdout)):
            self.assertEqual(bay, text)
            self.assertEqual(py, text)


if __name__ == "__main__":
    unittest.main()
