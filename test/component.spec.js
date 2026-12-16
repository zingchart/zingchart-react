const { expect } = require("chai");
const { calls, reset } = require("./setup.js");
const React = require("react");
const { createRoot } = require("react-dom/client");
const { act } = require("react-dom/test-utils");
const constants = require("zingchart-constants").default;
const ZingChart = require("../src/lib/Zingchart.js").default;

const { DEFAULT_WIDTH, DEFAULT_HEIGHT, DEFAULT_OUTPUT, METHOD_NAMES } =
  constants;

let container, root, ref;

function mount(props) {
  ref = React.createRef();
  act(() => {
    root.render(React.createElement(ZingChart, { ref, ...props }));
  });
}

const config = () => ({ type: "bar", series: [{ values: [1, 2, 3] }] });

describe("ZingChart component", function () {
  beforeEach(function () {
    reset();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(function () {
    act(() => root.unmount());
    container.remove();
  });

  describe("rendering", function () {
    it("renders a div with a generated zingchart-react-# id", function () {
      mount({ data: config() });
      expect(container.firstChild.tagName).to.equal("DIV");
      expect(container.firstChild.id).to.match(/^zingchart-react-\d+$/);
    });

    it("generates unique ids for multiple charts", function () {
      mount({ data: config() });
      const first = ref.current.id;
      act(() => root.unmount());
      root = createRoot(container);
      mount({ data: config() });
      expect(ref.current.id).to.not.equal(first);
    });

    it("uses the id prop when supplied", function () {
      mount({ data: config(), id: "my-chart" });
      expect(container.firstChild.id).to.equal("my-chart");
    });

    it("defaults width and height", function () {
      mount({ data: config() });
      expect(container.firstChild.style.width).to.equal("100%");
      expect(container.firstChild.style.height).to.equal("480px");
    });

    it("applies custom width and height", function () {
      mount({ data: config(), width: 300, height: "200px" });
      expect(container.firstChild.style.width).to.equal("300px");
      expect(container.firstChild.style.height).to.equal("200px");
    });
  });

  describe("zingchart.render", function () {
    it("renders once with the data and defaults", function () {
      const data = config();
      mount({ data, id: "c1" });
      expect(calls.render).to.have.length(1);
      const r = calls.render[0];
      expect(r.id).to.equal("c1");
      expect(r.data).to.equal(data);
      expect(r.width).to.equal(DEFAULT_WIDTH);
      expect(r.height).to.equal(DEFAULT_HEIGHT);
      expect(r.output).to.equal(DEFAULT_OUTPUT);
    });

    it("passes through a custom output", function () {
      mount({ data: config(), output: "canvas" });
      expect(calls.render[0].output).to.equal("canvas");
    });

    it("series prop overrides data.series", function () {
      const series = [{ values: [9, 9] }];
      mount({ data: config(), series });
      expect(calls.render[0].data.series).to.equal(series);
    });

    it("maps theme to defaults", function () {
      const theme = { palette: { line: [["#fff"]] } };
      mount({ data: config(), theme });
      expect(calls.render[0].defaults).to.equal(theme);
    });

    it("passes modules through", function () {
      mount({ data: config(), modules: "maps" });
      expect(calls.render[0].modules).to.equal("maps");
    });

    it("passes unrecognized props into the render object", function () {
      mount({ data: config(), customprogresslogo: "logo.png" });
      expect(calls.render[0].customprogresslogo).to.equal("logo.png");
    });
  });

  describe("events", function () {
    it("binds known events and invokes the handler with the result", function () {
      const seen = [];
      mount({ data: config(), id: "e1", complete: (e) => seen.push(e) });
      const binding = calls.bind.find((b) => b.eventName === "complete");
      expect(binding).to.exist;
      expect(binding.id).to.equal("e1");
      binding.fn({ ok: true });
      expect(seen).to.deep.equal([{ ok: true }]);
    });

    it("binds underscored event names directly", function () {
      const seen = [];
      mount({ data: config(), node_click: (e) => seen.push(e) });
      const binding = calls.bind.find((b) => b.eventName === "node_click");
      expect(binding).to.exist;
      binding.fn("y");
      expect(seen).to.deep.equal(["y"]);
    });

    it("binds events using '_' in place of '.'", function () {
      const seen = [];
      mount({ data: config(), maps_zoom: (e) => seen.push(e) });
      const binding = calls.bind.find((b) => b.eventName === "maps.zoom");
      expect(binding).to.exist;
      binding.fn("x");
      expect(seen).to.deep.equal(["x"]);
    });

    it("does not bind non-event props", function () {
      mount({ data: config(), width: 100, series: [], bogus: () => {} });
      expect(calls.bind).to.have.length(0);
    });
  });

  describe("methods", function () {
    it("exposes every zingchart method on the instance", function () {
      mount({ data: config() });
      METHOD_NAMES.forEach((name) => {
        expect(ref.current[name], name).to.be.a("function");
      });
    });

    it("forwards calls to zingchart.exec with the chart id", function () {
      mount({ data: config(), id: "m1" });
      const payload = { data: { values: [1] } };
      const result = ref.current.addplot(payload);
      expect(result).to.equal("addplot-result");
      const call = calls.exec.pop();
      expect(call).to.deep.equal({
        id: "m1",
        method: "addplot",
        args: payload,
      });
    });
  });

  describe("updates", function () {
    it("calls setdata when data changes", function () {
      mount({ data: config(), id: "u1" });
      const next = { type: "line", series: [{ values: [5] }] };
      mount({ data: next, id: "u1" });
      const call = calls.exec.find((c) => c.method === "setdata");
      expect(call).to.exist;
      expect(call.id).to.equal("u1");
      expect(call.args).to.deep.equal({ data: next });
    });

    it("calls setseriesdata when only series changes", function () {
      const data = { type: "line" };
      mount({ data, series: [{ values: [1] }], id: "u2" });
      mount({ data, series: [{ values: [2] }], id: "u2" });
      const call = calls.exec.find((c) => c.method === "setseriesdata");
      expect(call).to.exist;
      expect(call.args).to.deep.equal({
        graphid: 0,
        plotindex: 0,
        data: [{ values: [2] }],
      });
    });

    it("calls resize when width or height changes", function () {
      const data = config();
      mount({ data, width: 100, height: 100, id: "u3" });
      mount({ data, width: 200, height: 150, id: "u3" });
      const call = calls.exec.find((c) => c.method === "resize");
      expect(call).to.exist;
      expect(call.args).to.deep.equal({ width: 200, height: 150 });
    });

    it("does nothing when props are unchanged", function () {
      mount({ data: config(), id: "u4" });
      calls.exec.length = 0;
      mount({ data: config(), id: "u4" });
      expect(calls.exec).to.have.length(0);
    });
  });

  describe("unmount", function () {
    it("destroys the chart", function () {
      mount({ data: config(), id: "d1" });
      calls.exec.length = 0;
      act(() => root.unmount());
      expect(calls.exec).to.deep.equal([
        { id: "d1", method: "destroy", args: undefined },
      ]);
      root = createRoot(container);
    });
  });
});
