// Shared helpers for e2e tests: launch Chrome and load the built bundle,
// React and the real zingchart library into a fresh page.
const fs = require("fs");
const path = require("path");
const chai = require("chai");
chai.use(require("chai-fs"));
const { expect } = chai;
const puppeteer = require("puppeteer-core");

const root = path.resolve(__dirname, "../..");
const distFile = path.join(root, "dist/zingchart-react.cjs.js");

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].filter(Boolean);

const chromePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));

// Launches Chrome, or skips the calling mocha suite when none is installed.
async function launch(mochaCtx) {
  if (!chromePath) {
    console.log("      Chrome not found (set CHROME_PATH): skipping e2e");
    return mochaCtx.skip();
  }
  expect(distFile, "run `npm run build` first").to.be.a.file();
  return puppeteer.launch({
    executablePath: chromePath,
    headless: true,
    args: ["--no-sandbox"],
  });
}

// Opens a page with React + the zingchart-react bundle loaded.
// Exposes window.mount(props) and window.events (an array tests can push to).
async function newPage(browser, viewport) {
  const page = await browser.newPage();
  await page.setViewport(viewport || { width: 800, height: 600, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => {
    throw e;
  });
  await page.setContent(
    '<!DOCTYPE html><html><body style="margin:0;background:#fff"><div id="app"></div></body></html>'
  );
  await page.addScriptTag({ path: path.join(root, "node_modules/react/umd/react.development.js") });
  await page.addScriptTag({ path: path.join(root, "node_modules/react-dom/umd/react-dom.development.js") });
  // Load the cjs bundle with a minimal `require` shim for react.
  const code = fs.readFileSync(distFile, "utf8");
  await page.addScriptTag({
    content: `(function(){
      var module = { exports: {} }, exports = module.exports;
      var require = function (n) { if (n === "react") return window.React; throw new Error(n); };
      ${code}
      window.ZingChartReact = module.exports;
    })();`,
  });
  await page.evaluate(() => {
    window.events = [];
    window.mount = (props) => {
      window.reactRoot = window.reactRoot || ReactDOM.createRoot(document.getElementById("app"));
      window.chartRef = React.createRef();
      window.reactRoot.render(
        React.createElement(window.ZingChartReact, { ref: window.chartRef, ...props })
      );
    };
  });
  return page;
}

module.exports = { launch, newPage, root };
