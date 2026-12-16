// Visual regression tests. Each chart is screenshotted and compared against a
// baseline in test/e2e/screenshots/. Missing baselines are created on first
// run; refresh all of them with `UPDATE_SNAPSHOTS=1 npm run test:e2e`.
// Diffs are written next to the baseline as <name>.actual.png / <name>.diff.png.
//
// Note: text anti-aliasing differs between operating systems, so baselines are
// only reliable on the platform that generated them.
const fs = require("fs");
const path = require("path");
const { expect } = require("chai");
const { PNG } = require("pngjs");
const pixelmatch = require("pixelmatch");
const helpers = require("./helpers.js");

const SNAP_DIR = path.join(__dirname, "screenshots");
const UPDATE = !!process.env.UPDATE_SNAPSHOTS;
// Fraction of pixels allowed to differ before a test fails.
const MAX_DIFF_RATIO = 0.002;

// Animations are disabled so screenshots are deterministic.
const noAnim = { animation: { effect: 0, sequence: 0 } };
const values = [
  [4, 5, 3, 6, 2],
  [2, 3, 5, 1, 4],
];
const series = values.map((v) => ({ values: v }));

const charts = {
  "bar-svg": { data: { type: "bar", plot: noAnim, series } },
  "line-svg": { data: { type: "line", plot: noAnim, series } },
  "area-svg": { data: { type: "area", plot: noAnim, series } },
  "pie-svg": {
    data: {
      type: "pie",
      plot: noAnim,
      series: [{ values: [30] }, { values: [50] }, { values: [20] }],
    },
  },
  "bar-canvas": { data: { type: "bar", plot: noAnim, series }, output: "canvas" },
  "line-theme": {
    data: { type: "line", plot: noAnim, series },
    theme: { graph: { backgroundColor: "#fff3e0" }, plot: { lineColor: "#e91e63", lineWidth: 6 } },
  },
  "custom-size": { data: { type: "bar", plot: noAnim, series }, width: 400, height: 250 },
};

function compare(name, actualBuf) {
  const file = path.join(SNAP_DIR, `${name}.png`);
  const actualFile = path.join(SNAP_DIR, `${name}.actual.png`);
  const diffFile = path.join(SNAP_DIR, `${name}.diff.png`);
  fs.mkdirSync(SNAP_DIR, { recursive: true });

  if (UPDATE || !fs.existsSync(file)) {
    fs.writeFileSync(file, actualBuf);
    for (const f of [actualFile, diffFile]) if (fs.existsSync(f)) fs.unlinkSync(f);
    return;
  }

  const expected = PNG.sync.read(fs.readFileSync(file));
  const actual = PNG.sync.read(actualBuf);
  expect(
    [actual.width, actual.height],
    `${name}: screenshot size changed`
  ).to.deep.equal([expected.width, expected.height]);

  const diff = new PNG({ width: expected.width, height: expected.height });
  const changed = pixelmatch(expected.data, actual.data, diff.data, expected.width, expected.height, {
    threshold: 0.1,
  });
  const ratio = changed / (expected.width * expected.height);
  if (ratio > MAX_DIFF_RATIO) {
    fs.writeFileSync(actualFile, actualBuf);
    fs.writeFileSync(diffFile, PNG.sync.write(diff));
    expect.fail(
      `${name}: ${changed} pixels differ (${(ratio * 100).toFixed(2)}%); see ${path.relative(helpers.root, diffFile)}`
    );
  }
  for (const f of [actualFile, diffFile]) if (fs.existsSync(f)) fs.unlinkSync(f);
}

describe("E2E screenshots", function () {
  this.timeout(30000);
  let browser, page;

  before(async function () {
    browser = await helpers.launch(this);
  });
  after(async function () {
    if (browser) await browser.close();
  });
  beforeEach(async function () {
    page = await helpers.newPage(browser);
  });
  afterEach(async function () {
    await page.close();
  });

  const render = async (props) => {
    await page.evaluate(
      (p) => window.mount({ id: "chart", complete: () => window.events.push("complete"), ...p }),
      props
    );
    await page.waitForFunction("window.events.indexOf('complete') !== -1", { timeout: 10000 });
    // let any final paint settle
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  };

  const shoot = async () => (await (await page.$("#chart")).screenshot({ type: "png" }));

  Object.entries(charts).forEach(([name, props]) => {
    it(`matches baseline: ${name}`, async function () {
      await render(props);
      compare(name, await shoot());
    });
  });

  it("matches baseline: bar chart after the data prop changes", async function () {
    await render(charts["bar-svg"]);
    await page.evaluate(() => {
      window.events.length = 0;
      window.mount({
        id: "chart",
        data: {
          type: "line",
          plot: { animation: { effect: 0, sequence: 0 } },
          series: [{ values: [9, 1, 8, 2, 7] }],
        },
        complete: () => window.events.push("complete"),
      });
    });
    await page.waitForFunction("window.chartRef.current.getcharttype({}) === 'line'");
    await page.evaluate(() => new Promise((r) => setTimeout(r, 500)));
    compare("updated-data", await shoot());
  });
});
