// Syntax highlighting
(function (root) {
  "use strict";

  const ID = "[A-Za-z_\\u1700-\\u171F][A-Za-z0-9_\\u1700-\\u171F]*";
  const TOKEN = new RegExp(
    [
      "(#[^\\n]*)", // 1 comment
      "((?:[rRbBuUfF]{1,2})?(?:" + // 2 string
        '"""[\\s\\S]*?(?:"""|$)' +
        "|'''[\\s\\S]*?(?:'''|$)" +
        '|"(?:[^"\\\\\\n]|\\\\[\\s\\S])*(?:"|(?=\\n)|$)' +
        "|'(?:[^'\\\\\\n]|\\\\[\\s\\S])*(?:'|(?=\\n)|$)" +
        "))",
      "(\\b0[xXoObB][0-9a-fA-F_]+|\\b\\d[\\d_]*(?:\\.[\\d_]*)?(?:[eE][+-]?\\d+)?[jJ]?|\\.\\d+(?:[eE][+-]?\\d+)?)", // 3 number
      "(" + ID + ")", // 4 name
    ].join("|"),
    "g"
  );

  function escape(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function make(sets) {
    return function highlight(text) {
      let html = "";
      let last = 0;
      let afterDefiner = false;
      TOKEN.lastIndex = 0;
      let m;
      while ((m = TOKEN.exec(text))) {
        const gap = text.slice(last, m.index);
        html += escape(gap);
        if (gap.trim() !== "") afterDefiner = false;
        let cls = null;
        const tok = m[0];
        if (m[1] !== undefined) cls = "c";
        else if (m[2] !== undefined) cls = "s";
        else if (m[3] !== undefined) cls = "n";
        else {
          const prev = text.slice(0, m.index).trimEnd().slice(-1);
          if (afterDefiner) cls = "d";
          else if (sets.keywords.has(tok)) cls = "k";
          else if (sets.constants.has(tok)) cls = "v";
          else if (prev === ".") cls = sets.methods.has(tok) ? "m" : null;
          else if (sets.builtins.has(tok)) cls = "b";
          afterDefiner = sets.definers.has(tok);
        }
        if (cls !== "d" && m[4] === undefined) afterDefiner = false;
        html += cls ? '<span class="t' + cls + '">' + escape(tok) + "</span>" : escape(tok);
        last = TOKEN.lastIndex;
        if (tok === "") TOKEN.lastIndex++;
      }
      return html + escape(text.slice(last));
    };
  }

  const PYTHON_KEYWORDS = (
    "and as assert async await break class continue def del elif else except finally for from " +
    "global if import in is lambda nonlocal not or pass raise return try while with yield match case"
  ).split(" ");

  function fromWords(words) {
    const constants = new Set(["True", "False", "None"]);
    const pick = (group, field) => words.filter((w) => w.group === group).map((w) => w[field]);
    const bayOf = (py) => (words.find((w) => w.python === py) || {}).bay;

    const baypy = make({
      keywords: new Set(pick("keyword", "bay").filter((b) => !["True", "False", "None"].includes(words.find((w) => w.bay === b).python))),
      constants: new Set(["True", "False", "None"].map(bayOf)),
      builtins: new Set(pick("builtin", "bay")),
      methods: new Set(pick("method", "bay")),
      definers: new Set([bayOf("def"), bayOf("class")]),
    });
    const python = make({
      keywords: new Set(PYTHON_KEYWORDS),
      constants,
      builtins: new Set(pick("builtin", "python")),
      methods: new Set(pick("method", "python")),
      definers: new Set(["def", "class"]),
    });
    return { baypy, python };
  }

  const api = { make, fromWords };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BaypyHighlight = api;
})(typeof self !== "undefined" ? self : this);
