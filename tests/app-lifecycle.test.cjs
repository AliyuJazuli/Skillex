const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "app-lifecycle.js"), "utf8");

function createElement(id) {
  const listeners = {};
  return {
    id,
    dataset: {},
    disabled: false,
    open: false,
    textContent: "",
    addEventListener(type, handler) {
      listeners[type] = handler;
    },
    async dispatch(type) {
      return listeners[type]?.();
    },
    showModal() {
      this.open = true;
    },
    close() {
      this.open = false;
    }
  };
}

function createLifecycle({ waiting = null, installed = false, userAgent = "Mozilla/5.0 (Windows NT 10.0)" } = {}) {
  const ids = [
    "app-update-status",
    "app-install-status",
    "install-app",
    "check-app-update",
    "app-version",
    "install-app-heading",
    "app-install-title",
    "app-install-description",
    "app-install-dialog",
    "close-app-install-dialog",
    "app-update-dialog",
    "keep-current-version",
    "apply-app-update"
  ];
  const elements = new Map(ids.map((id) => [id, createElement(id)]));
  const stored = new Map();
  const windowListeners = new Map();
  const errors = [];
  let updateCalls = 0;
  const registration = {
    waiting,
    installing: null,
    addEventListener() {},
    async update() {
      updateCalls += 1;
    }
  };
  const navigator = {
    platform: "Win32",
    maxTouchPoints: 0,
    standalone: installed,
    userAgent,
    serviceWorker: {
      controller: {},
      register: async () => registration,
      addEventListener() {}
    }
  };
  const window = {
    SKILLEX_APP_VERSION: "test-version",
    isSecureContext: true,
    matchMedia: () => ({ matches: installed }),
    addEventListener(type, handler) {
      windowListeners.set(type, handler);
    },
    location: { reload() {} }
  };
  const document = {
    getElementById: (id) => elements.get(id) || null
  };
  const sessionStorage = {
    getItem: (key) => stored.get(key) || null,
    setItem: (key, value) => stored.set(key, value)
  };
  const console = { error: (...args) => errors.push(args) };

  vm.runInNewContext(source, { console, document, navigator, sessionStorage, window }, {
    filename: "app-lifecycle.js"
  });
  window.SkillexAppLifecycle.initSettings();

  return {
    elements,
    errors,
    registration,
    stored,
    dispatchWindowEvent: (type, event) => windowListeners.get(type)?.(event),
    get updateCalls() { return updateCalls; }
  };
}

test("install fallback opens device-specific instructions when no native prompt is available", async () => {
  const lifecycle = createLifecycle({
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"
  });
  const button = lifecycle.elements.get("install-app");

  assert.equal(button.textContent, "Install Skillex");
  await button.dispatch("click");

  assert.equal(button.textContent, "Install Skillex");
  assert.equal(lifecycle.elements.get("app-install-dialog").open, true);
  assert.match(lifecycle.elements.get("app-install-description").textContent, /Safari.*Share.*Add to Home Screen/);
});

test("installed app shows removal instructions instead of a disabled install button", async () => {
  const lifecycle = createLifecycle({ installed: true });
  const button = lifecycle.elements.get("install-app");

  assert.equal(button.textContent, "Uninstall instructions");
  assert.equal(button.disabled, false);
  assert.equal(lifecycle.elements.get("install-app-heading").textContent, "Installed on this device");
  await button.dispatch("click");

  assert.equal(lifecycle.elements.get("app-install-dialog").open, true);
  assert.equal(lifecycle.elements.get("app-install-title").textContent, "Remove Skillex from this device");
  assert.match(lifecycle.elements.get("app-install-description").textContent, /cannot uninstall apps for you/);
});

test("native install prompt is invoked and reports an accepted install", async () => {
  const lifecycle = createLifecycle();
  let promptCalls = 0;
  lifecycle.dispatchWindowEvent("beforeinstallprompt", {
    preventDefault() {},
    prompt() { promptCalls += 1; },
    userChoice: Promise.resolve({ outcome: "accepted" })
  });

  await lifecycle.elements.get("install-app").dispatch("click");

  assert.equal(promptCalls, 1);
  assert.match(lifecycle.elements.get("app-install-status").textContent, /Installation accepted/);
  lifecycle.dispatchWindowEvent("appinstalled");
  assert.equal(lifecycle.elements.get("install-app").textContent, "Uninstall instructions");
});

test("update check reports current version and keeps a dismissed update available on demand", async () => {
  const noUpdate = createLifecycle();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.match(noUpdate.elements.get("app-update-status").textContent, /No updates available/);

  const messages = [];
  const lifecycle = createLifecycle({
    waiting: { postMessage: (message) => messages.push(message) }
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(lifecycle.elements.get("app-update-dialog").open, true);

  await lifecycle.elements.get("check-app-update").dispatch("click");
  assert.equal(lifecycle.elements.get("app-update-dialog").open, true);

  await lifecycle.elements.get("keep-current-version").dispatch("click");
  assert.equal(lifecycle.elements.get("app-update-dialog").open, false);
  assert.equal(lifecycle.stored.get("skillex-update-dismissed-version"), "test-version");

  await lifecycle.elements.get("check-app-update").dispatch("click");
  assert.equal(lifecycle.elements.get("app-update-dialog").open, true);
  await lifecycle.elements.get("apply-app-update").dispatch("click");
  assert.equal(messages[0].type, "SKIP_WAITING");
  assert.ok(lifecycle.updateCalls >= 3);
  assert.deepEqual(lifecycle.errors, []);
});
