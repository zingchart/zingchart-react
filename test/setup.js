// Test harness: provides a DOM, a stubbed `zingchart` library and a babel
// require hook so the ES/JSX source in src/ can be tested directly.
const Module = require("module");
const path = require("path");
const babel = require("@babel/core");
const { JSDOM } = require("jsdom");

const dom = new JSDOM("<!DOCTYPE html><html><body></body></html>", {
  pretendToBeVisual: true,
});
global.window = dom.window;
global.document = dom.window.document;
Object.defineProperty(global, "navigator", {
  value: dom.window.navigator,
  configurable: true,
});
global.IS_REACT_ACT_ENVIRONMENT = true;

// Records every call made to the zingchart library.
const calls = { render: [], exec: [], bind: [] };
const zingchartStub = {
  render: (obj) => calls.render.push(obj),
  exec: (id, method, args) => {
    calls.exec.push({ id, method, args });
    return `${method}-result`;
  },
  bind: (id, eventName, fn) => calls.bind.push({ id, eventName, fn }),
};
global.window.zingchart = zingchartStub;

const stubs = { zingchart: zingchartStub };
const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  if (stubs[request]) return stubs[request];
  return originalLoad.call(this, request, ...rest);
};

// Transpile files in src/ with the project's babel config.
// zingchart-constants is published as ESM only, so it is transpiled too.
const srcDir = path.resolve(__dirname, "../src");
const constantsDir = path.resolve(__dirname, "../node_modules/zingchart-constants");
const originalJs = Module._extensions[".js"];
Module._extensions[".js"] = function (module, filename) {
  if (filename.startsWith(srcDir) || filename.startsWith(constantsDir)) {
    const { code } = babel.transformFileSync(filename, {
      configFile: path.resolve(__dirname, "../.babelrc"),
    });
    return module._compile(code, filename);
  }
  return originalJs(module, filename);
};

function reset() {
  calls.render.length = 0;
  calls.exec.length = 0;
  calls.bind.length = 0;
  global.window.ZCReact.instances = {};
}

module.exports = { calls, reset, zingchartStub };
