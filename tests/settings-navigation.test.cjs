const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const navigationSource = fs.readFileSync(path.join(root, "js", "settings-navigation.js"), "utf8");

test("desktop and mobile settings navigation scroll to the chosen section", () => {
  const revealCalls = [];
  const scrollCalls = [];
  const focusCalls = [];
  const createButton = (target) => {
    const attributes = new Map();
    const classes = new Set();
    return {
      dataset: { settingsTarget: target },
      attributes,
      classList: {
        toggle(name, enabled) {
          if (enabled) classes.add(name);
          else classes.delete(name);
        }
      },
      setAttribute(name, value) {
        attributes.set(name, value);
      },
      getAttribute(name) {
        return attributes.get(name) || null;
      },
      removeAttribute(name) {
        attributes.delete(name);
      },
      scrollIntoView(options) {
        revealCalls.push(options);
      }
    };
  };
  const desktopButton = createButton("security-settings");
  const mobileButton = createButton("security-settings");
  const section = {
    id: "security-settings",
    scrollIntoView: (options) => scrollCalls.push(options),
    focus: (options) => focusCalls.push(options)
  };
  const createNav = (button) => {
    const listeners = {};
    return {
      dataset: {},
      listeners,
      addEventListener(type, handler) {
        listeners[type] = handler;
      },
      contains: (element) => element === button,
      querySelectorAll: () => [button]
    };
  };
  const desktopNav = createNav(desktopButton);
  const mobileNav = createNav(mobileButton);
  const navs = [desktopNav, mobileNav];
  const document = {
    documentElement: { classList: { contains: () => false } },
    getElementById: (id) => id === section.id ? section : null,
    querySelectorAll: (selector) => selector === ".settings-nav, .settings-nav-mobile"
      ? navs
      : selector === ".settings-nav-mobile [data-settings-target]" ? [mobileButton] : []
  };
  const window = {
    matchMedia: () => ({ matches: false }),
    SkillexShowToast: () => {}
  };

  vm.runInNewContext(navigationSource, { document, window, console }, { filename: "settings-navigation.js" });
  assert.equal(typeof desktopNav.listeners.click, "function");
  assert.equal(typeof mobileNav.listeners.click, "function");
  assert.equal(desktopButton.getAttribute("aria-current"), "location");
  assert.equal(mobileButton.getAttribute("aria-current"), "location");

  desktopNav.listeners.click({
    target: { closest: (selector) => selector === "[data-settings-target]" ? desktopButton : null }
  });
  mobileNav.listeners.click({
    target: { closest: (selector) => selector === "[data-settings-target]" ? mobileButton : null }
  });

  assert.equal(scrollCalls.length, 2);
  assert.equal(scrollCalls[0].behavior, "smooth");
  assert.equal(scrollCalls[0].block, "start");
  assert.equal(focusCalls[0].preventScroll, true);
  assert.equal(revealCalls.length, 2);
  assert.equal(revealCalls[0].inline, "center");
});

test("desktop and mobile settings links share valid section targets", () => {
  const settings = fs.readFileSync(path.join(root, "settings.html"), "utf8");
  const desktopNav = settings.match(/<nav class="settings-nav"[\s\S]*?<\/nav>/)?.[0];
  const mobileNav = settings.match(/<nav class="settings-nav-mobile"[\s\S]*?<\/nav>/)?.[0];
  assert.ok(desktopNav);
  assert.ok(mobileNav);

  const targetsIn = (markup) => [...markup.matchAll(/data-settings-target="([^"]+)"/g)]
    .map((match) => match[1]);
  const targets = targetsIn(desktopNav);
  const mobileTargets = targetsIn(mobileNav);
  const controls = [...desktopNav.matchAll(/aria-controls="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(targets, [
    "appearance-settings",
    "app-settings",
    "notification-settings",
    "accessibility-settings",
    "data-settings",
    "security-settings",
    "account-settings"
  ]);
  assert.deepEqual(controls, targets);
  assert.deepEqual(mobileTargets, targets);
  assert.doesNotMatch(desktopNav, /<a\b/);
  targets.forEach((target) => {
    assert.match(settings, new RegExp(`id="${target}"`));
  });
});

test("guest settings expose preferences while account controls stay member-only", () => {
  const settings = fs.readFileSync(path.join(root, "settings.html"), "utf8");
  const app = fs.readFileSync(path.join(root, "js", "script.js"), "utf8");
  const navigation = fs.readFileSync(path.join(root, "js", "navigation.js"), "utf8");

  assert.match(settings, /id="appearance-settings"/);
  assert.match(settings, /id="app-settings"/);
  assert.match(settings, /id="notification-settings"/);
  assert.match(settings, /id="accessibility-settings"/);
  assert.match(settings, /id="data-settings"[^>]*data-auth="member-only" hidden/);
  assert.match(settings, /id="security-settings"[^>]*data-auth="member-only" hidden/);
  assert.match(settings, /id="account-settings"[^>]*data-auth="member-only" hidden/);
  assert.match(app, /const protectedPages = \["dashboard\.html", "profile\.html", "saved-skills\.html", "messages\.html"\]/);
  assert.equal([...navigation.matchAll(/class="quick-nav__link" data-mobile-primary href="/g)].length, 5);
  assert.doesNotMatch(navigation, /data-mobile-primary href="settings\.html"/);
  assert.match(navigation, /href="settings\.html" data-auth="settings"/);
  assert.match(navigation, /href="messages\.html" data-auth="member-only"/);
});
