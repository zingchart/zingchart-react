// End-to-end tests: run the built dist bundle in a real headless Chrome with
// the real zingchart library (jsdom has no canvas support, so can't be used).
// Requires `npm run build` first and a Chrome install (set CHROME_PATH to
// override auto-detection).
const { expect } = require("chai");
const helpers = require("./helpers.js");

describe("E2E (real zingchart in Chrome)", function () {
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

  const waitForChart = () =>
    page.waitForFunction("window.events.indexOf('complete') !== -1", { timeout: 10000 });

  const mountBar = (extra = "") =>
    page.evaluate(`window.mount({
      id: "chart",
      data: { type: "bar", series: [{ values: [4, 5, 3] }, { values: [1, 2, 3] }] },
      complete: function () { window.events.push("complete"); }
      ${extra}
    })`);

  it("renders an svg chart by default", async function () {
    await mountBar();
    await waitForChart();
    const result = await page.evaluate(() => ({
      svg: !!document.querySelector("#chart svg"),
      canvas: !!document.querySelector("#chart canvas"),
    }));
    expect(result).to.deep.equal({ svg: true, canvas: false });
  });

  it("renders to canvas with output='canvas'", async function () {
    await mountBar(', output: "canvas"');
    await waitForChart();
    expect(await page.evaluate(() => !!document.querySelector("#chart canvas"))).to.equal(true);
  });

  it("applies default and custom sizes", async function () {
    await mountBar();
    await waitForChart();
    let size = await page.evaluate(() => {
      const r = document.getElementById("chart").getBoundingClientRect();
      return [Math.round(r.width), Math.round(r.height)];
    });
    expect(size[1]).to.equal(480);
    expect(size[0]).to.be.greaterThan(100);

    await page.evaluate(() =>
      window.mount({
        id: "chart",
        data: { type: "bar", series: [{ values: [4, 5, 3] }, { values: [1, 2, 3] }] },
        width: 300,
        height: 200,
        complete: function () {},
      })
    );
    // The chart itself is resized (note: the outer container div keeps its old
    // style because the component's shouldComponentUpdate never re-renders).
    await page.waitForFunction(
      'document.getElementById("chart-wrapper").getBoundingClientRect().height === 200'
    );
    size = await page.evaluate(() => {
      const r = document.getElementById("chart-wrapper").getBoundingClientRect();
      return [Math.round(r.width), Math.round(r.height)];
    });
    expect(size).to.deep.equal([300, 200]);
  });

  it("autogenerates an id when none is given", async function () {
    await page.evaluate(() => window.mount({ data: { type: "line", series: [{ values: [1, 2] }] } }));
    await page.waitForSelector('[id^="zingchart-react-"] svg');
  });

  it("series prop overrides data.series", async function () {
    await page.evaluate(`window.mount({
      id: "chart",
      data: { type: "line", series: [{ values: [1, 2, 3] }] },
      series: [{ values: [7, 8] }, { values: [9, 9] }],
      complete: function () { window.events.push("complete"); }
    })`);
    await waitForChart();
    const values = await page.evaluate(() =>
      window.chartRef.current.getseriesvalues({ plotindex: 0 })
    );
    expect(JSON.stringify(values)).to.equal("[7,8]");
    expect(await page.evaluate(() => window.chartRef.current.getplotlength({}))).to.equal(2);
  });

  it("fires zingchart events to props handlers", async function () {
    await mountBar();
    await waitForChart();
    expect(await page.evaluate(() => window.events)).to.include("complete");
  });

  it("binds events with '_' names (node_click)", async function () {
    await mountBar(', node_click: function (e) { window.events.push("node_click:" + e.plotindex + ":" + e.nodeindex); }');
    await waitForChart();
    await page.evaluate(() => window.chartRef.current.clicknode({ plotindex: 0, nodeindex: 1 }));
    await page.waitForFunction("window.events.indexOf('node_click:0:1') !== -1", { timeout: 5000 });
  });

  it("exposes zingchart methods on the ref", async function () {
    await mountBar();
    await waitForChart();
    const result = await page.evaluate(() => {
      const c = window.chartRef.current;
      const before = c.getplotlength({});
      c.addplot({ data: { values: [5, 3, 3], text: "new" } });
      return { before, after: c.getplotlength({}), type: c.getcharttype({}) };
    });
    expect(result).to.deep.equal({ before: 2, after: 3, type: "vbar" });
  });

  it("updates the chart when the data prop changes", async function () {
    await mountBar();
    await waitForChart();
    await page.evaluate(() =>
      window.mount({
        id: "chart",
        data: { type: "line", series: [{ values: [1, 2, 3, 4] }] },
        complete: function () {},
      })
    );
    await page.waitForFunction(
      "window.chartRef.current.getcharttype({}) === 'line'",
      { timeout: 10000 }
    );
    expect(await page.evaluate(() => window.chartRef.current.getplotlength({}))).to.equal(1);
  });

  it("destroys the chart on unmount", async function () {
    await mountBar();
    await waitForChart();
    await page.evaluate(() => window.reactRoot.unmount());
    await page.waitForFunction('!document.getElementById("chart")');
    // zingchart no longer knows about the destroyed chart
    expect(await page.evaluate(() => window.zingchart.exec("chart", "getcharttype"))).to.not.equal("bar");
  });
});
