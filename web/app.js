"use strict";

(function () {
  const PYODIDE_VERSION = "0.29.4";
  const PYODIDE_URL = "https://cdn.jsdelivr.net/pyodide/v" + PYODIDE_VERSION + "/full/";
  const SETTINGS_KEY = "baypy-settings-v2";
  const CODE_KEY = "baypy-code-v2";
  const MAX_OUTPUT = 200000;

  const $ = (sel) => document.querySelector(sel);
  const editor = $("#code");
  const hl = $("#hl");
  const activeLine = $("#active-line");
  const gutter = $("#gutter");
  const term = $("#terminal");
  const pythonView = $("#python");
  const statusEl = $("#status");
  const runBtn = $("#run");
  const stopBtn = $("#stop");
  const chip = $("#run-chip");
  const startDlg = $("#start");
  const imeBtn = $("#ime");
  const wordsEl = $("#words");
  const searchBox = $("#search");
  const workspace = $("#workspace");
  const splitter = $("#splitter");
  const toastEl = $("#toast");

  const B = self.BAYPY_BUNDLE;
  if (!B) {
    statusEl.dataset.state = "error";
    statusEl.textContent = "Missing baypy-bundle.js";
    term.textContent = "baypy-bundle.js was not found. Build it first:\n\n    python scripts/build_web.py --serve";
    return;
  }

  const toBaybayin = self.BaypyTranslit.make(B.spelling);
  const highlight = self.BaypyHighlight.fromWords(B.words);
  const PY_TO_BAY = {};
  for (const w of B.words) if (!(w.python in PY_TO_BAY)) PY_TO_BAY[w.python] = w.bay;
  const IMPORT_LINE = new Set(["import", "from", PY_TO_BAY.import, PY_TO_BAY.from]);
  const IMPORT_KEYWORDS = new Set(["import", "from", "as", "angkatin", "mula", "bilang"]);

  // Settings

  const settings = { theme: null, fontSize: 16, ime: true, split: 0.58, showStart: true };
  try {
    Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}"));
  } catch (_) {
  }
  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (_) {}
  }

  let toastTimer = 0;
  function toast(text) {
    toastEl.textContent = text;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 1800);
  }

  // Worker

  let worker = null;
  let nextId = 1;
  let pending = new Map();
  let ready = false;
  let busy = false;

  function call(type, data) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      worker.postMessage({ id, type, ...data });
    });
  }

  function startWorker() {
    ready = false;
    statusEl.dataset.state = "loading";
    statusEl.textContent = "Loading Python…";
    worker = new Worker("worker.js");
    worker.onmessage = (event) => {
      const m = event.data;
      if (m.type === "stdout") termWrite(m.text, "out");
      else if (m.type === "stderr") termWrite(m.text, "err");
      else if (m.type === "result") {
        const p = pending.get(m.id);
        pending.delete(m.id);
        if (!p) return;
        if (m.error) p.reject(new Error(m.error));
        else p.resolve(m.result);
      }
    };
    worker.onerror = (event) => {
      statusEl.dataset.state = "error";
      statusEl.textContent = "Python failed to start";
      termNote("Could not start Python: " + (event.message || "unknown error"));
    };
    call("init", { indexURL: PYODIDE_URL, files: B.files })
      .then((info) => {
        ready = true;
        statusEl.dataset.state = "ready";
        statusEl.textContent = "Python " + info.python;
        $("#runtime").textContent = "Python " + info.python + " · Pyodide " + PYODIDE_VERSION;
        refreshPython();
      })
      .catch((err) => {
        if (err.message === "stopped") return;
        statusEl.dataset.state = "error";
        statusEl.textContent = "Python failed to load";
        termNote(
          "Could not load Python from cdn.jsdelivr.net (" + err.message + "). " +
            "Check your internet connection, then reload the page."
        );
      });
  }

  function killWorker() {
    if (worker) worker.terminate();
    for (const p of pending.values()) p.reject(new Error("stopped"));
    pending = new Map();
  }

  // Terminal

  // Input works by rerunning the program with each new answer
  let session = null;
  let shown = 0;
  let replaySkip = 0;
  let outputSize = 0;
  let stdinEl = null;

  function showPlaceholder() {
    term.innerHTML =
      '<div class="placeholder"><b></b>' +
      "<span>When your program asks for input with ᜁᜆᜈᜓᜅ᜔ (itanong), type the answer right here.</span></div>";
    term.querySelector("b").textContent = "Press Run or Ctrl+Enter to run " + $("#filename").textContent + ".";
  }

  function termClear() {
    term.textContent = "";
    outputSize = 0;
  }

  function append(text, cls) {
    if (outputSize > MAX_OUTPUT) return;
    outputSize += text.length;
    if (outputSize > MAX_OUTPUT) {
      text = "\n[Output cut off here: too much to show.]\n";
      cls = "note";
    }
    const last = term.lastChild;
    if (last && last.nodeType === 1 && last.className === cls && last !== stdinEl) {
      last.textContent += text;
    } else {
      const span = document.createElement("span");
      span.className = cls;
      span.textContent = text;
      if (stdinEl && stdinEl.parentNode === term) term.insertBefore(span, stdinEl);
      else term.append(span);
    }
    term.scrollTop = term.scrollHeight;
  }

  function termWrite(text, cls) {
    if (term.querySelector(".placeholder")) termClear();
    if (replaySkip > 0) {
      const n = Math.min(replaySkip, text.length);
      replaySkip -= n;
      text = text.slice(n);
      if (!text) return;
    }
    shown += text.length;
    append(text, cls);
  }

  function termNote(text) {
    if (term.querySelector(".placeholder")) termClear();
    const atLineStart = !term.textContent || term.textContent.endsWith("\n");
    append((atLineStart ? "" : "\n") + text + "\n", "note");
  }

  function setChip(state, text) {
    chip.hidden = !state;
    chip.dataset.state = state || "";
    chip.textContent = text || "";
  }

  function updateButtons() {
    stopBtn.hidden = !(busy || session);
  }

  function formatMs(ms) {
    return ms < 1000 ? Math.max(1, Math.round(ms)) + " ms" : (ms / 1000).toFixed(2) + " s";
  }

  function startRun() {
    removeStdin();
    if (busy) {
      killWorker();
      busy = false;
      startWorker();
    }
    session = { code: editor.value, seed: Math.floor(Math.random() * 2147483647), answers: [] };
    shown = 0;
    termClear();
    selectTab("terminal");
    if (!ready) termNote("Waiting for Python to finish loading…");
    execute();
  }

  async function execute() {
    const s = session;
    replaySkip = shown;
    busy = true;
    setChip("running", "Running");
    updateButtons();
    try {
      const r = await call("run", { code: s.code, answers: s.answers, seed: s.seed });
      if (s !== session) return;
      if (r.status === "input") {
        setChip("input", "Waiting for input");
        askForInput(s);
      } else {
        setChip(r.status, r.status === "ok" ? "Done · " + formatMs(r.ms) : "Error");
        session = null;
      }
    } catch (err) {
      if (err.message !== "stopped" && s === session) {
        termNote(err.message);
        setChip("error", "Error");
        session = null;
      }
    } finally {
      if (s === session || !session) busy = false;
      updateButtons();
    }
  }

  function askForInput(s) {
    const input = document.createElement("input");
    input.className = "stdin";
    input.type = "text";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.setAttribute("aria-label", "Answer for the program");
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const value = input.value;
        removeStdin();
        append(value + "\n", "typed");
        shown += value.length + 1; // the rerun prints it
        s.answers.push(value);
        execute();
      } else if (e.key === "c" && e.ctrlKey && !input.value.slice(input.selectionStart, input.selectionEnd)) {
        e.preventDefault();
        stop();
      }
    });
    stdinEl = input;
    term.append(input);
    term.scrollTop = term.scrollHeight;
    input.focus({ preventScroll: true });
  }

  function removeStdin() {
    if (stdinEl) stdinEl.remove();
    stdinEl = null;
  }

  function stop() {
    if (!busy && !session) return;
    removeStdin();
    session = null;
    if (busy) {
      killWorker();
      busy = false;
      termNote("Stopped. Restarting Python…");
      startWorker();
    } else {
      termNote("Stopped.");
    }
    setChip("error", "Stopped");
    updateButtons();
  }

  term.addEventListener("click", () => {
    if (stdinEl && !window.getSelection().toString()) stdinEl.focus();
  });

  // Python tab

  let translateTimer = 0;
  function refreshPython() {
    clearTimeout(translateTimer);
    translateTimer = setTimeout(() => {
      if (!ready || busy || $("#view-python").hidden) return;
      const source = editor.value;
      call("translate", { code: source })
        .then((r) => {
          if (editor.value === source) pythonView.innerHTML = highlight.python(r.code);
        })
        .catch(() => {});
    }, 200);
  }

  // Editor

  let suppressIme = false;

  function insertText(text, start, end) {
    suppressIme = true;
    editor.focus();
    editor.setSelectionRange(start, end);
    const ok = document.execCommand && document.execCommand("insertText", false, text);
    if (!ok) {
      editor.setRangeText(text, start, end, "end");
      editor.dispatchEvent(new Event("input"));
    }
    suppressIme = false;
  }

  function lineHeight() {
    return parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--code-line")) || 28;
  }
  function padTop() {
    return parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--pad-top")) || 14;
  }

  let gutterLines = 0;
  let currentLine = -1;
  function updateGutter() {
    const lines = editor.value.split("\n").length;
    if (lines !== gutterLines) {
      gutterLines = lines;
      let html = "";
      for (let i = 1; i <= lines; i++) html += "<span>" + i + "</span>";
      gutter.innerHTML = html;
      currentLine = -1;
    }
  }

  function updateCaret() {
    const pos = editor.selectionStart;
    const before = editor.value.slice(0, pos);
    const line = before.split("\n").length - 1;
    const col = pos - (before.lastIndexOf("\n") + 1) + 1;
    $("#cursor-pos").textContent = "Ln " + (line + 1) + ", Col " + col;
    if (line !== currentLine) {
      if (gutter.children[currentLine]) gutter.children[currentLine].classList.remove("on");
      if (gutter.children[line]) gutter.children[line].classList.add("on");
      currentLine = line;
    }
    syncScroll();
  }

  function updateHighlight() {
    hl.innerHTML = highlight.baypy(editor.value);
  }

  function syncScroll() {
    // translate, not scrollTop, so the layers stay lined up
    const x = editor.scrollLeft;
    const y = editor.scrollTop;
    hl.style.transform = "translate(" + -x + "px, " + -y + "px)";
    gutter.style.transform = "translateY(" + -y + "px)";
    activeLine.style.transform = "translateY(" + (padTop() + Math.max(currentLine, 0) * lineHeight() - y) + "px)";
  }

  function onEdited() {
    updateGutter();
    updateHighlight();
    updateCaret();
    refreshPython();
    saveCode();
  }

  // "code", "string", "fexpr" or "comment"
  function lineState(text) {
    let quote = null;
    let isF = false;
    let depth = 0;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quote) {
        if (depth > 0) {
          if (ch === "{") depth++;
          else if (ch === "}") depth--;
        } else if (ch === "\\") i++;
        else if (ch === quote) quote = null;
        else if (isF && ch === "{") {
          if (text[i + 1] === "{") i++;
          else depth = 1;
        }
      } else if (ch === '"' || ch === "'") {
        quote = ch;
        depth = 0;
        isF = /(^|[^A-Za-z0-9_])([fF]|[rR][fF]|[fF][rR])$/.test(text.slice(0, i));
      } else if (ch === "#") return "comment";
    }
    if (!quote) return "code";
    return depth > 0 ? "fexpr" : "string";
  }

  const WORD_CHAR = /[A-Za-z0-9_Ññᜀ-ᜟ]/;
  const BOUNDARY = /[\s()[\]{}:,.=+\-*/<>!%&|^~;@]/;

  function convertWordEndingAt(end) {
    const text = editor.value;
    let start = end;
    while (start > 0 && WORD_CHAR.test(text[start - 1])) start--;
    const word = text.slice(start, end);
    if (!/[A-Za-zÑñ]/.test(word) || /^[0-9]/.test(word)) return; // skip numbers like 0x1f

    const lineStart = text.lastIndexOf("\n", start - 1) + 1;
    const before = text.slice(lineStart, start);
    const state = lineState(before);
    const prev = text[start - 1] || "";
    let replacement;

    if (state === "comment") return;
    if (state === "string") {
      if (prev === "\\" || prev === "%") return; // \n, %d
      replacement = toBaybayin(word);
    } else {
      if (prev === "!") return; // {x!r}
      if (state === "fexpr" && prev === ":") return; // {x:s}
      if (prev === ".") {
        const owner = /([A-Za-z0-9_]+)\.$/.exec(before);
        if (owner && /^[A-Za-z_]/.test(owner[1])) return; // math.sqrt
      }
      const first = before.trim().split(/\s+/)[0];
      if (IMPORT_LINE.has(first) && !IMPORT_KEYWORDS.has(word.toLowerCase())) return; // module names
      replacement = PY_TO_BAY[word] || toBaybayin(word);
    }
    if (replacement === word) return;

    const caret = editor.selectionStart;
    insertText(replacement, start, end);
    const shift = replacement.length - word.length;
    editor.setSelectionRange(caret + shift, caret + shift);
  }

  const PAIRS = { "(": ")", "[": "]", "{": "}", '"': '"', "'": "'" };
  const CLOSERS = new Set([")", "]", "}", '"', "'"]);
  const PAIR_BEFORE = /^($|[\s)\]}:,.;])/;

  function toggleComment() {
    const v = editor.value;
    const s = editor.selectionStart;
    const e = editor.selectionEnd;
    const from = v.lastIndexOf("\n", s - 1) + 1;
    let to = v.indexOf("\n", e - (e > s && v[e - 1] === "\n" ? 1 : 0));
    if (to === -1) to = v.length;
    const lines = v.slice(from, to).split("\n");
    const allCommented = lines.every((l) => !l.trim() || /^\s*#/.test(l));
    const out = lines.map((l) => {
      if (!l.trim()) return l;
      if (allCommented) return l.replace(/^(\s*)# ?/, "$1");
      return l.replace(/^(\s*)/, "$1# ");
    });
    const text = out.join("\n");
    insertText(text, from, to);
    editor.setSelectionRange(from, from + text.length);
  }

  let escPressed = false;

  editor.addEventListener("keydown", (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const s = editor.selectionStart;
    const end = editor.selectionEnd;
    const v = editor.value;

    if (mod && e.key === "Enter") {
      e.preventDefault();
      startRun();
      return;
    }
    if (mod && (e.key === "b" || e.key === "B")) {
      e.preventDefault();
      setIme(!settings.ime);
      return;
    }
    if (mod && e.key === "/") {
      e.preventDefault();
      toggleComment();
      return;
    }
    if (e.key === "Escape") {
      escPressed = true;
      return;
    }
    if (e.key === "Tab" && !mod && !e.altKey) {
      if (escPressed) return;
      e.preventDefault();
      if (e.shiftKey) {
        const lineStart = v.lastIndexOf("\n", s - 1) + 1;
        const lead = /^ {1,4}/.exec(v.slice(lineStart));
        if (lead) insertText("", lineStart, lineStart + lead[0].length);
      } else {
        insertText("    ", s, end);
      }
      return;
    }
    escPressed = false;
    if (mod || e.altKey || e.isComposing) return;

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (settings.ime) convertWordEndingAt(editor.selectionStart);
      const p = editor.selectionStart;
      const lineStart = editor.value.lastIndexOf("\n", p - 1) + 1;
      const line = editor.value.slice(lineStart, p);
      let indent = /^[ \t]*/.exec(line)[0];
      if (/[:([{]\s*(#.*)?$/.test(line) && lineState(line) !== "comment") indent += "    ";
      insertText("\n" + indent, p, editor.selectionEnd);
      return;
    }

    if (e.key === "Backspace" && s === end && s > 0) {
      const lineStart = v.lastIndexOf("\n", s - 1) + 1;
      const lead = v.slice(lineStart, s);
      if (PAIRS[v[s - 1]] && PAIRS[v[s - 1]] === v[s]) {
        e.preventDefault();
        insertText("", s - 1, s + 1);
      } else if (lead.length >= 4 && /^ +$/.test(lead)) {
        e.preventDefault();
        const n = lead.length % 4 || 4;
        insertText("", s - n, s);
      }
      return;
    }

    if (CLOSERS.has(e.key) && s === end && v[s] === e.key) {
      e.preventDefault();
      if (settings.ime && BOUNDARY.test(e.key)) convertWordEndingAt(s);
      const p = editor.selectionStart + 1;
      editor.setSelectionRange(p, p);
      return;
    }

    if (PAIRS[e.key]) {
      const open = e.key;
      const close = PAIRS[open];
      const isQuote = open === '"' || open === "'";
      if (s !== end) {
        e.preventDefault();
        const inner = v.slice(s, end);
        insertText(open + inner + close, s, end);
        editor.setSelectionRange(s + 1, s + 1 + inner.length);
        return;
      }
      const lineStart = v.lastIndexOf("\n", s - 1) + 1;
      const state = lineState(v.slice(lineStart, s));
      if (state === "comment") return;
      if (isQuote) {
        if (state !== "code") return;
        // after a letter, only for prefixes like f"" and rb""
        const afterLetter = /[A-Za-z0-9_ᜀ-ᜟ]/.test(v[s - 1] || "");
        if (afterLetter && !/(^|[^A-Za-z0-9_ᜀ-ᜟ])[rRbBuUfF]{1,2}$/.test(v.slice(lineStart, s))) return;
      }
      if (!PAIR_BEFORE.test(v.slice(s))) return;
      e.preventDefault();
      if (settings.ime && BOUNDARY.test(open)) convertWordEndingAt(s);
      const p = editor.selectionStart;
      insertText(open + close, p, p);
      editor.setSelectionRange(p + 1, p + 1);
    }
  });

  editor.addEventListener("input", (e) => {
    onEdited();
    if (suppressIme || !settings.ime || e.isComposing) return;
    if (e.inputType === "insertText" && e.data && BOUNDARY.test(e.data.slice(-1))) {
      convertWordEndingAt(editor.selectionStart - 1);
    } else if (e.inputType === "insertLineBreak" || e.inputType === "insertParagraph") {
      convertWordEndingAt(editor.selectionStart - 1);
    }
  });
  editor.addEventListener("scroll", syncScroll);
  document.addEventListener("selectionchange", () => {
    if (document.activeElement === editor) updateCaret();
  });
  editor.addEventListener("click", updateCaret);
  editor.addEventListener("keyup", updateCaret);

  function setEditor(code) {
    insertText(code, 0, editor.value.length);
    editor.setSelectionRange(0, 0);
    editor.scrollTop = 0;
    editor.scrollLeft = 0;
    onEdited();
  }

  function setIme(on) {
    settings.ime = on;
    imeBtn.classList.toggle("on", on);
    imeBtn.setAttribute("aria-pressed", String(on));
    imeBtn.lastChild.textContent = on ? "Baybayin typing: on" : "Baybayin typing: off";
    saveSettings();
  }
  imeBtn.addEventListener("click", () => {
    setIme(!settings.ime);
    toast(settings.ime ? "Baybayin typing on" : "Baybayin typing off: you're typing Latin letters");
  });


  // Files

  const BLANK_NAME = "main.bay";
  let currentExample = null;

  function exampleFileName(ex) {
    return ex.id.replace(/^\d+_/, "") + ".bay";
  }

  function setFile(name, exampleId) {
    currentExample = exampleId;
    $("#filename").textContent = name;
    const label = exampleId ? "Reset to the example" : "Clear the file";
    $("#reset").title = label;
    $("#reset").setAttribute("aria-label", label);
    if (term.querySelector(".placeholder")) showPlaceholder();
  }

  // Undoable with Ctrl+Z
  function replaceFile(code, name, exampleId) {
    const before = editor.value;
    setEditor(code);
    setFile(name, exampleId);
    saveCode();
    if (before.trim() && before !== code) toast("Ctrl+Z brings back your previous code");
  }

  function newBlankFile() {
    replaceFile("", BLANK_NAME, null);
    editor.focus();
  }

  function openExample(id) {
    const ex = B.examples.find((x) => x.id === id);
    if (ex) replaceFile(ex.code, exampleFileName(ex), ex.id);
  }

  $("#reset").addEventListener("click", () => {
    if (currentExample) openExample(currentExample);
    else replaceFile("", $("#filename").textContent, null);
  });

  // Start dialog

  function renderExampleCards() {
    const grid = $("#example-grid");
    grid.textContent = "";
    for (const ex of B.examples) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "example-card";
      card.dataset.id = ex.id;

      const title = document.createElement("b");
      title.textContent = ex.title;
      card.append(title);
      if (ex.about) {
        const about = document.createElement("span");
        about.className = "about";
        about.textContent = ex.about;
        card.append(about);
      }
      const firstLine = ex.code.split("\n").find((l) => l.trim() && !l.trim().startsWith("#")) || "";
      const preview = document.createElement("pre");
      preview.className = "preview";
      preview.setAttribute("aria-hidden", "true");
      preview.innerHTML = highlight.baypy(firstLine.trim());
      card.append(preview);
      if (ex.tags && ex.tags.length) {
        const tags = document.createElement("span");
        tags.className = "tags";
        for (const t of ex.tags) {
          const tag = document.createElement("span");
          tag.textContent = t;
          tags.append(tag);
        }
        card.append(tags);
      }
      card.addEventListener("click", () => {
        closeStart();
        openExample(ex.id);
      });
      grid.append(card);
    }
  }

  function openStart() {
    const lines = editor.value.split("\n").length;
    const hasWork = editor.value.trim() !== "";
    const cont = $("#start-continue");
    cont.hidden = !hasWork;
    if (hasWork) {
      $("#continue-detail").textContent =
        $("#filename").textContent + " · " + lines + (lines === 1 ? " line" : " lines");
    }
    for (const card of $("#example-grid").children) {
      card.classList.toggle("current", card.dataset.id === currentExample);
    }
    $("#start-on-open").checked = settings.showStart !== false;
    if (typeof startDlg.showModal === "function") {
      if (!startDlg.open) startDlg.showModal();
    } else {
      startDlg.setAttribute("open", "");
    }
    (hasWork ? cont : $("#start-blank")).focus();
  }

  function closeStart() {
    if (typeof startDlg.close === "function") startDlg.close();
    else startDlg.removeAttribute("open");
  }

  $("#new").addEventListener("click", openStart);
  $("#start-close").addEventListener("click", closeStart);
  $("#start-blank").addEventListener("click", () => {
    closeStart();
    newBlankFile();
  });
  $("#start-continue").addEventListener("click", closeStart);
  startDlg.addEventListener("click", (e) => {
    if (e.target === startDlg) closeStart();
  });
  startDlg.addEventListener("close", () => editor.focus());
  $("#start-on-open").addEventListener("change", (e) => {
    settings.showStart = e.target.checked;
    saveSettings();
  });

  $("#copy").addEventListener("click", () => {
    const done = () => toast("Code copied");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(editor.value).then(done, () => {
        editor.select();
        toast("Press Ctrl+C to copy the selected code");
      });
    } else {
      editor.select();
      toast("Press Ctrl+C to copy the selected code");
    }
  });

  $("#download").addEventListener("click", () => {
    const blob = new Blob([editor.value], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = $("#filename").textContent;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  $("#convert").addEventListener("click", async () => {
    if (!ready) {
      toast("Python is still loading. Try again in a moment.");
      return;
    }
    const r = await call("fromLatin", { code: editor.value });
    if (r.code === editor.value) {
      toast("Nothing to convert");
      return;
    }
    const caret = editor.selectionStart;
    setEditor(r.code);
    editor.setSelectionRange(Math.min(caret, r.code.length), Math.min(caret, r.code.length));
    toast("Converted to Baybayin. Ctrl+Z undoes it.");
  });

  function applyFontSize() {
    const size = Math.min(26, Math.max(12, settings.fontSize));
    settings.fontSize = size;
    document.documentElement.style.setProperty("--code-size", size + "px");
    document.documentElement.style.setProperty("--code-line", Math.round(size * 1.75) + "px");
    syncScroll();
  }
  $("#font-down").addEventListener("click", () => {
    settings.fontSize -= 1;
    applyFontSize();
    saveSettings();
  });
  $("#font-up").addEventListener("click", () => {
    settings.fontSize += 1;
    applyFontSize();
    saveSettings();
  });

  const SUN =
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>';
  const MOON = '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>';
  const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
  function isDark() {
    const t = document.documentElement.dataset.theme;
    return t ? t === "dark" : darkQuery.matches;
  }
  function paintThemeIcon() {
    $("#theme svg").innerHTML = isDark() ? SUN : MOON;
  }
  $("#theme").addEventListener("click", () => {
    settings.theme = isDark() ? "light" : "dark";
    document.documentElement.dataset.theme = settings.theme;
    paintThemeIcon();
    saveSettings();
  });
  darkQuery.addEventListener("change", paintThemeIcon);

  runBtn.addEventListener("click", startRun);
  stopBtn.addEventListener("click", stop);
  $("#clear").addEventListener("click", () => {
    // keep the counters so reruns still skip old output
    const keep = stdinEl;
    termClear();
    if (keep) term.append(keep);
    if (!keep) setChip(null);
  });

  // Splitter

  function applySplit() {
    const r = Math.min(0.78, Math.max(0.25, settings.split));
    settings.split = r;
    workspace.style.setProperty("--split", r * 100 + "fr");
    workspace.style.setProperty("--split-rest", (1 - r) * 100 + "fr");
  }
  splitter.addEventListener("pointerdown", (e) => {
    splitter.setPointerCapture(e.pointerId);
    splitter.classList.add("dragging");
    document.body.classList.add("resizing");
  });
  splitter.addEventListener("pointermove", (e) => {
    if (!splitter.hasPointerCapture(e.pointerId)) return;
    const rect = workspace.getBoundingClientRect();
    settings.split = (e.clientX - rect.left) / rect.width;
    applySplit();
  });
  const endDrag = () => {
    splitter.classList.remove("dragging");
    document.body.classList.remove("resizing");
    saveSettings();
  };
  splitter.addEventListener("pointerup", endDrag);
  splitter.addEventListener("pointercancel", endDrag);
  splitter.addEventListener("dblclick", () => {
    settings.split = 0.58;
    applySplit();
    saveSettings();
  });
  splitter.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    settings.split += e.key === "ArrowLeft" ? -0.03 : 0.03;
    applySplit();
    saveSettings();
  });

  // Tabs

  const tabs = ["terminal", "python", "words"];
  function selectTab(name) {
    for (const t of tabs) {
      const on = t === name;
      $("#tab-" + t).setAttribute("aria-selected", String(on));
      $("#tab-" + t).tabIndex = on ? 0 : -1;
      $("#view-" + t).hidden = !on;
    }
    $("#clear").hidden = name !== "terminal";
    chip.style.visibility = name === "terminal" ? "" : "hidden";
    if (name === "python") refreshPython();
  }
  for (const t of tabs) $("#tab-" + t).addEventListener("click", () => selectTab(t));
  $("#tabs").addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    if (!e.target.matches(".tab")) return;
    const i = tabs.findIndex((t) => $("#tab-" + t).getAttribute("aria-selected") === "true");
    const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
    selectTab(next);
    $("#tab-" + next).focus();
  });

  // Words

  const GROUPS = { keyword: "Keywords", builtin: "Built-in functions", method: "Methods" };
  function renderWords() {
    const raw = searchBox.value.trim();
    const q = raw.toLowerCase();
    wordsEl.textContent = "";
    let shownWords = 0;
    for (const [group, label] of Object.entries(GROUPS)) {
      const rows = B.words.filter(
        (w) =>
          w.group === group &&
          (!q || [w.latin, w.python, w.meaning].some((x) => x.toLowerCase().includes(q)) || w.bay.includes(raw))
      );
      if (!rows.length) continue;
      const h = document.createElement("h3");
      h.textContent = label;
      wordsEl.append(h);
      for (const w of rows) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "word";
        b.title = "Insert " + w.latin + " at the cursor";
        b.innerHTML =
          '<span class="b" lang="tl-Tglg"></span><span class="l"></span><span class="p"></span><span class="m"></span>';
        b.children[0].textContent = w.bay;
        b.children[1].textContent = w.latin;
        b.children[2].textContent = w.python;
        b.children[3].textContent = w.meaning;
        b.addEventListener("click", () => insertText(w.bay, editor.selectionStart, editor.selectionEnd));
        wordsEl.append(b);
        shownWords++;
      }
    }
    if (!shownWords) {
      const p = document.createElement("p");
      p.className = "empty-words";
      p.textContent = "No word matches “" + raw + "”.";
      wordsEl.append(p);
    }
  }
  searchBox.addEventListener("input", renderWords);

  // Storage

  let saveTimer = 0;
  function saveCode() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(
          CODE_KEY,
          JSON.stringify({ code: editor.value, example: currentExample, file: $("#filename").textContent })
        );
      } catch (_) {}
    }, 300);
  }

  function restore() {
    try {
      const s = JSON.parse(localStorage.getItem(CODE_KEY) || "null");
      if (s && typeof s.code === "string") {
        editor.value = s.code;
        const known = s.example && B.examples.some((x) => x.id === s.example);
        setFile(s.file || BLANK_NAME, known ? s.example : null);
        return s.code.trim() !== "";
      }
    } catch (_) {}
    editor.value = "";
    setFile(BLANK_NAME, null);
    return false;
  }

  // Start

  const hadWork = restore();
  applyFontSize();
  applySplit();
  setIme(settings.ime !== false);
  paintThemeIcon();
  updateGutter();
  updateHighlight();
  updateCaret();
  renderWords();
  showPlaceholder();
  selectTab("terminal");
  renderExampleCards();
  startWorker();
  if (!hadWork || settings.showStart !== false) openStart();
})();
