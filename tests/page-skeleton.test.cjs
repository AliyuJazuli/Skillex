const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "page-skeleton.js"), "utf8");

test("hiding an unused page skeleton does not trigger a layout flush or entry animation", () => {
  const classes = new Set();
  let layoutReads = 0;
  const body = {
    dataset: {},
    attributes: {},
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); }
    },
    get offsetWidth() {
      layoutReads += 1;
      return 0;
    },
    append() {}
  };
  const main = { innerHTML: "" };
  const skeleton = {
    dataset: {},
    attributes: {},
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    querySelector: () => main
  };
  const document = {
    body,
    createElement: () => skeleton
  };
  const window = {
    location: { pathname: "/index.html" },
    setTimeout() {}
  };

  vm.runInNewContext(source, { document, window }, { filename: "page-skeleton.js" });
  window.SkillexPageSkeleton.hide();

  assert.equal(skeleton.dataset.visible, "false");
  assert.equal(body.attributes["aria-busy"], "false");
  assert.equal(layoutReads, 0);
  assert.equal(classes.has("page-entering"), false);
});
