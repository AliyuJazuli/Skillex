const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "admin.js"), "utf8");

function createElement(id) {
  const listeners = new Map();
  const fields = new Map();
  return {
    id,
    hidden: false,
    textContent: "",
    dataset: {},
    children: [],
    classList: { toggle() {} },
    style: { setProperty() {} },
    setAttribute() {},
    addEventListener(type, callback) {
      listeners.set(type, callback);
    },
    async dispatch(type) {
      return listeners.get(type)?.({ currentTarget: this, target: this });
    },
    replaceChildren(...children) {
      this.children = children;
    },
    append(...children) {
      this.children.push(...children);
    },
    reset() {},
    elements: {
      namedItem(name) {
        if (!fields.has(name)) fields.set(name, createElement(name));
        return fields.get(name);
      }
    }
  };
}

function createDashboard({ session = null, fetcher } = {}) {
  const elements = new Map();
  const tabStorage = {
    getItem() { return null; },
    setItem() {},
    removeItem() {}
  };
  const signOutCalls = [];
  let clientOptions;
  let activeSession = session;
  const root = createElement("html");
  root.dataset = { themePreference: "light" };
  const body = createElement("body");
  const document = {
    documentElement: root,
    body,
    createElement,
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, createElement(id));
      return elements.get(id);
    },
    querySelector() { return null; },
    querySelectorAll() { return []; }
  };
  const window = {
    SKILLEX_SUPABASE_CONFIG: { url: "https://example.supabase.co", publishableKey: "test-key" },
    sessionStorage: tabStorage,
    location: { origin: "https://example.test", hostname: "example.test" },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    supabase: {
      createClient(_url, _key, options) {
        clientOptions = options;
        return {
          auth: {
            async getSession() {
              return { data: { session: activeSession }, error: null };
            },
            async signOut(options) {
              signOutCalls.push(options);
              activeSession = null;
              return { error: null };
            },
            onAuthStateChange() {}
          }
        };
      }
    }
  };
  vm.runInNewContext(source, {
    document,
    window,
    console,
    URL,
    fetch: fetcher || global.fetch
  }, { filename: "admin.js" });

  return {
    clientOptions,
    elements,
    getElement: (id) => document.getElementById(id),
    signOutCalls,
    tabStorage
  };
}

test("owner session is isolated to tab storage and sign-out clears private dashboard state", async () => {
  const dashboard = createDashboard();
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(dashboard.clientOptions.auth.storage, dashboard.tabStorage);
  assert.equal(dashboard.clientOptions.auth.storageKey, "skillex-owner-session");
  assert.equal(dashboard.clientOptions.auth.persistSession, true);

  const requests = dashboard.getElement("admin-requests");
  requests.children = ["cached private request"];
  await dashboard.getElement("admin-sign-out").dispatch("click");

  assert.equal(dashboard.signOutCalls.length, 1);
  assert.equal(dashboard.signOutCalls[0].scope, "local");
  assert.deepEqual(requests.children, []);
  assert.equal(dashboard.getElement("admin-workspace").hidden, true);
  assert.equal(dashboard.getElement("admin-auth").hidden, false);
  assert.equal(dashboard.getElement("admin-auth-status").textContent, "You have been signed out.");
});

test("expired owner authorization clears dashboard data after concurrent requests", async () => {
  const session = {
    access_token: "test-owner-token",
    user: { email: "owner@example.test" }
  };
  const metrics = Object.fromEntries([
    "totalRequests", "pendingRequests", "approvedRequests", "invitedRequests", "completedRequests",
    "declinedRequests", "members", "publishedPosts", "communityPosts", "hiddenPosts", "removedPosts",
    "publishedPages", "sitePages", "publishedAnnouncements", "announcements", "draftAnnouncements"
  ].map((key) => [key, 0]));
  const jsonResponse = (status, data) => ({
    status,
    ok: status < 400,
    headers: { get: () => "application/json" },
    json: async () => data
  });
  const fetcher = async (url) => {
    const resource = new URL(url).searchParams.get("resource");
    if (resource === "overview") return jsonResponse(200, { metrics });
    if (resource === "requests") return jsonResponse(401, { error: "Your owner session has expired." });
    await new Promise((resolve) => setTimeout(resolve, 10));
    if (resource === "members") {
      return jsonResponse(200, {
        members: [{ id: "private-member", name: "Private Member", email: "private@example.test" }],
        hasMore: false
      });
    }
    if (resource === "moderation") return jsonResponse(200, { posts: [] });
    if (resource === "announcements") return jsonResponse(200, { announcements: [] });
    if (resource === "pages") return jsonResponse(200, { pages: [] });
    throw new Error(`Unexpected resource: ${resource}`);
  };
  const dashboard = createDashboard({ session, fetcher });
  await new Promise((resolve) => setTimeout(resolve, 40));

  assert.equal(dashboard.signOutCalls.length, 1);
  assert.deepEqual(dashboard.getElement("admin-metrics").children, []);
  assert.deepEqual(dashboard.getElement("admin-members").children, []);
  assert.equal(dashboard.getElement("admin-workspace").hidden, true);
  assert.equal(dashboard.getElement("admin-auth").hidden, false);
  assert.equal(dashboard.getElement("admin-auth-status").textContent, "Your owner session has expired.");
});
