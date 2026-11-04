// Port of baypy/transliterate.py (the tests check they match)
(function (root) {
  "use strict";

  function make(t) {
    const LATIN = /[A-Za-zÑñ]+/g;

    function fold(word) {
      let w = word.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(t.special, w)) w = t.special[w];
      for (const [from, to] of t.foreign) w = w.split(from).join(to);
      return w;
    }

    function word(raw) {
      const w = fold(raw);
      let out = "";
      let i = 0;
      while (i < w.length) {
        const ch = w[i];
        let cons;
        if (w.startsWith("ng", i)) {
          cons = t.consonants.ng;
          i += 2;
        } else if (t.consonants[ch] !== undefined) {
          cons = t.consonants[ch];
          i += 1;
        } else {
          out += t.independent[ch] !== undefined ? t.independent[ch] : ch;
          i += 1;
          continue;
        }
        if (i < w.length && t.signs[w[i]] !== undefined) {
          out += cons + t.signs[w[i]];
          i += 1;
        } else {
          out += cons + t.virama;
        }
      }
      return out;
    }

    return function toBaybayin(text) {
      return text.replace(LATIN, word);
    };
  }

  const api = { make };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BaypyTranslit = api;
})(typeof self !== "undefined" ? self : this);
