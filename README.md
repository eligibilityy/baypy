Baypy
=====

A programming language project where you can write code in the Filipino script Baybayin.

## Example

Baypy
```python
ᜆᜓᜃᜓᜌᜒᜈ᜔ ᜊᜆᜒ(ᜉᜅᜎᜈ᜔):
    ᜁᜊᜎᜒᜃ᜔ f"ᜃᜓᜋᜓᜐ᜔ᜆ, {ᜉᜅᜎᜈ᜔}!"

ᜊᜏᜆ᜔ ᜆᜂ ᜐ ["ᜋᜍᜒᜌ", "ᜊᜓᜈᜒᜉᜐᜒᜌᜓ"]:
    ᜃᜓᜅ᜔ ᜑᜊ(ᜆᜂ) > 4:
        ᜁᜉᜃᜒᜆ(ᜊᜆᜒ(ᜆᜂ))
```

Tagalog
```python
tukuyin bati(pangalan):
    ibalik f"Kumusta, {pangalan}!"

bawat tao sa [...]:
    kung haba(tao) > 4:
        ipakita(bati(tao))
```

Python
```python
def ᜊᜆᜒ(ᜉᜅᜎᜈ᜔):
    return f"ᜃᜓᜋᜓᜐ᜔ᜆ, {ᜉᜅᜎᜈ᜔}!"

for ᜆᜂ in ["ᜋᜍᜒᜌ", "ᜊᜓᜈᜒᜉᜐᜒᜌᜓ"]:
    if len(ᜆᜂ) > 4:
        print(ᜊᜆᜒ(ᜆᜂ))
```

Your own names (ᜊᜆᜒ, ᜉᜅᜎᜈ᜔) stay in Baybayin. Python 3 already accepts
Baybayin letters in identifiers, so only the keywords and built-ins need
translating.

## Usage

Needs Python 3.11 or newer.

```sh
pip install -e .
baypy examples/05_palamig.bay   # run a file
baypy                           # interactive prompt
baypy -p file.bay               # show the Python
baypy -l file.txt               # Latin letters -> Baybayin
baypy -k                        # list every word
```

`-l` lets you write on a normal keyboard: `kung tama: ipakita("oo")` becomes
`ᜃᜓᜅ᜔ ᜆᜋ: ᜁᜉᜃᜒᜆ("ᜂᜂ")`.

## Playground

```sh
python scripts/build_web.py --serve
```

Then open http://localhost:8000. To put it online, push to GitHub and set
*Settings → Pages → Source* to **GitHub Actions**.

## Common words

| Baybayin | Tagalog | Python |
|---|---|---|
| ᜃᜓᜅ᜔ / ᜃᜓᜈ᜔ᜇᜒ_ᜃᜓᜅ᜔ / ᜃᜓᜈ᜔ᜇᜒ | kung / kundi_kung / kundi | `if` / `elif` / `else` |
| ᜊᜏᜆ᜔ … ᜐ | bawat … sa | `for … in` |
| ᜑᜊᜅ᜔ | habang | `while` |
| ᜆᜓᜃᜓᜌᜒᜈ᜔ / ᜁᜊᜎᜒᜃ᜔ | tukuyin / ibalik | `def` / `return` |
| ᜂᜍᜒ | uri | `class` |
| ᜆᜋ / ᜋᜎᜒ / ᜏᜎ | tama / mali / wala | `True` / `False` / `None` |
| ᜀᜆ᜔ / ᜂ / ᜑᜒᜈ᜔ᜇᜒ | at / o / hindi | `and` / `or` / `not` |
| ᜐᜓᜊᜓᜃᜈ᜔ / ᜐᜎᜓᜑᜒᜈ᜔ | subukan / saluhin | `try` / `except` |
| ᜀᜅ᜔ᜃᜆᜒᜈ᜔ | angkatin | `import` |
| ᜁᜉᜃᜒᜆ / ᜁᜆᜈᜓᜅ᜔ | ipakita / itanong | `print` / `input` |
| ᜑᜊ / ᜐᜃ᜔ᜎᜏ᜔ | haba / saklaw | `len` / `range` |

The full list is in `baypy/keywords.py`, `baypy -k`, and the playground's Words tab.

## Things to know

- There are no capital letters, so `Hayop` and `hayop` are the same name.
- e and i are the same letter, and so are o and u.
- ᜐ means `in` and ᜂ means `or`, so don't use them as variable names.
- Module names stay in Latin: `ᜀᜅ᜔ᜃᜆᜒᜈ᜔ random`.

## Tests

```sh
python -m unittest discover -s tests
```

## Credits

- Inspired by [zhpy](https://github.com/gasolin/zhpy).
- The playground runs Python in the browser with [Pyodide](https://pyodide.org).
