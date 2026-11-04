// Runs Python off the main thread, so Stop can kill it
"use strict";

let py = null;
let playground = null;
let queue = Promise.resolve();

function post(type, data) {
  self.postMessage({ type, ...data });
}

async function init({ indexURL, files }) {
  importScripts(indexURL + "pyodide.js");
  py = await self.loadPyodide({ indexURL });
  // raw writes, so prompts show up before a newline
  for (const [stream, setter] of [["stdout", "setStdout"], ["stderr", "setStderr"]]) {
    const decoder = new TextDecoder();
    py[setter]({
      write(bytes) {
        post(stream, { text: decoder.decode(bytes, { stream: true }) });
        return bytes.length;
      },
    });
  }
  py.FS.mkdirTree("/baypy_src/baypy");
  for (const [path, text] of Object.entries(files)) {
    py.FS.writeFile("/baypy_src/" + path, text, { encoding: "utf8" });
  }
  py.runPython("import sys; sys.path.insert(0, '/baypy_src'); import baypy.playground");
  // keep mod alive: these functions are borrowed from it
  const mod = py.pyimport("baypy.playground");
  playground = { run: mod.run, to_python: mod.to_python, from_latin: mod.from_latin };
  const version = py.runPython("import sys; sys.version.split()[0]");
  return { python: version };
}

const handlers = {
  init,
  translate: ({ code }) => ({ code: playground.to_python(code) }),
  fromLatin: ({ code }) => ({ code: playground.from_latin(code) }),
  run: ({ code, answers, seed }) => {
    const started = performance.now();
    const pyAnswers = py.toPy(answers || []);
    try {
      const status = playground.run.callKwargs(code, pyAnswers, { interactive: true, seed });
      return { status, ms: performance.now() - started };
    } finally {
      pyAnswers.destroy();
    }
  },
};

self.onmessage = (event) => {
  const { id, type, ...data } = event.data;
  queue = queue.then(async () => {
    try {
      const result = await handlers[type](data);
      post("result", { id, result });
    } catch (err) {
      post("result", { id, error: String((err && err.message) || err) });
    }
  });
};
