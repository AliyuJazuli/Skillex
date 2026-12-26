const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const backendSource = fs.readFileSync(path.join(__dirname, "..", "js", "backend.js"), "utf8");

function createBackend(client, fetchImpl = global.fetch, extraContext = {}) {
  const context = {
    URL,
    window: {
      SKILLEX_SUPABASE_CONFIG: {
        url: "https://example.supabase.co",
        publishableKey: "sb_publishable_test"
      },
      supabase: {
        createClient(url, key) {
          assert.equal(url, "https://example.supabase.co");
          assert.equal(key, "sb_publishable_test");
          return client;
        }
      }
    },
    fetch: fetchImpl,
    crypto: { randomUUID: () => "avatar-test-id" }
  };
  Object.assign(context, extraContext);
  vm.runInNewContext(backendSource, context, { filename: "backend.js" });
  return context.window.SkillexBackend;
}

test("account deletion reauthenticates, calls the protected function, and clears the local session", async () => {
  const userId = "11111111-1111-4111-8111-111111111111";
  const calls = [];
  const client = {
    auth: {
      async getSession() {
        return { data: { session: { user: { id: userId, email: "member@example.com" } } }, error: null };
      },
      async signInWithPassword(credentials) {
        calls.push({ operation: "reauthenticate", credentials });
        return {
          data: { user: { id: userId }, session: { access_token: "fresh-member-token" } },
          error: null
        };
      },
      async signOut(options) {
        calls.push({ operation: "signOut", options });
        return { data: null, error: null };
      }
    }
  };
  const backend = createBackend(client, async (url, options) => {
    calls.push({ operation: "delete", url, options });
    return { ok: true, json: async () => ({ deleted: true, warnings: [] }) };
  });

  const result = await backend.deleteAccount("current-password", userId);

  assert.deepEqual(JSON.parse(JSON.stringify(result)), { deleted: true, warnings: [] });
  assert.deepEqual(calls.map(({ operation }) => operation), ["reauthenticate", "delete", "signOut"]);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].credentials)), {
    email: "member@example.com",
    password: "current-password"
  });
  assert.equal(calls[1].url, "/.netlify/functions/delete-account");
  assert.equal(calls[1].options.method, "POST");
  assert.equal(calls[1].options.headers.Authorization, "Bearer fresh-member-token");
  assert.equal(calls[1].options.body, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[2].options)), { scope: "local" });
});

function createQueryClient(responses = {}) {
  const calls = [];
  const client = {
    auth: {
      async getSession() {
        return {
          data: { session: { access_token: "test-member-token", user: { id: "member-id" } } },
          error: null
        };
      }
    },
    rpc(name, args) {
      calls.push({ operation: "rpc", name, args });
      return Promise.resolve(responses.rpc?.[name] || { data: [], error: null });
    },
    from(table) {
      const query = {
        table,
        operation: "select",
        filters: [],
        select(columns, options) {
          calls.push({ table, operation: "select", columns, options });
          return this;
        },
        eq(column, value) {
          this.filters.push(["eq", column, value]);
          return this;
        },
        neq(column, value) {
          this.filters.push(["neq", column, value]);
          return this;
        },
        is(column, value) {
          this.filters.push(["is", column, value]);
          return this;
        },
        in(column, values) {
          this.filters.push(["in", column, values]);
          return this;
        },
        limit(count) {
          this.limitCount = count;
          return this;
        },
        or(expression) {
          this.filters.push(["or", expression]);
          return this;
        },
        order(column, options) {
          this.orderBy = [column, options];
          return this;
        },
        delete() {
          this.operation = "delete";
          return this;
        },
        update(values) {
          this.operation = "update";
          this.values = values;
          return this;
        },
        insert(values) {
          this.operation = "insert";
          this.values = values;
          return this;
        },
        upsert(values) {
          this.operation = "upsert";
          this.values = values;
          return this;
        },
        single() {
          calls.push({
            table,
            operation: this.operation,
            filters: this.filters,
            values: this.values
          });
          const response = responses[table]?.[this.operation] || { data: [], error: null };
          return Promise.resolve(response);
        },
        then(resolve, reject) {
          calls.push({
            table,
            operation: this.operation,
            filters: this.filters,
            values: this.values
          });
          const response = responses[table]?.[this.operation] || { data: [], error: null };
          return Promise.resolve(response).then(resolve, reject);
        }
      };
      return query;
    }
  };
  return { client, calls };
}

test("sending a swap message trims its body and binds it to the current request participant", async () => {
  const message = {
    id: "message-id",
    swap_request_id: "request-id",
    sender_id: "member-id",
    body: "Hello there",
    created_at: "2026-12-25T12:00:00Z",
    read_at: null
  };
  const { client, calls } = createQueryClient({
    swap_messages: { insert: { data: message, error: null } }
  });
  const backend = createBackend(client);

  const result = await backend.sendSwapMessage("request-id", "member-id", "  Hello there  ");

  assert.equal(result.body, "Hello there");
  const insertCall = calls.find((call) => call.operation === "insert");
  assert.equal(insertCall.table, "swap_messages");
  assert.deepEqual(JSON.parse(JSON.stringify(insertCall.values)), {
    swap_request_id: "request-id",
    sender_id: "member-id",
    body: "Hello there"
  });
});

test("loading a swap conversation returns the newest page in chronological order", async () => {
  const { client, calls } = createQueryClient({
    swap_messages: {
      select: {
        data: [
          { id: "newer", created_at: "2026-12-25T12:02:00Z" },
          { id: "older", created_at: "2026-12-25T12:01:00Z" }
        ],
        error: null
      }
    }
  });
  const backend = createBackend(client);

  const messages = await backend.loadSwapMessages("request-id", 50);

  assert.deepEqual(messages.map((entry) => entry.id), ["older", "newer"]);
  const queryCall = calls.find((call) => call.filters);
  assert.deepEqual(JSON.parse(JSON.stringify(queryCall.filters)), [["eq", "swap_request_id", "request-id"]]);
});

test("marking messages read only targets unread messages from the conversation partner", async () => {
  const { client, calls } = createQueryClient({
    swap_messages: { update: { data: [{ id: "message-id" }], error: null } }
  });
  const backend = createBackend(client);

  const updated = await backend.markSwapMessagesRead("request-id", "member-id");

  assert.equal(updated.length, 1);
  const updateCall = calls.find((call) => call.operation === "update");
  assert.deepEqual(JSON.parse(JSON.stringify(updateCall.filters)), [
    ["eq", "swap_request_id", "request-id"],
    ["neq", "sender_id", "member-id"],
    ["is", "read_at", null]
  ]);
});

test("message hiding and unsending use per-user records and sender-scoped deletion", async () => {
  const { client, calls } = createQueryClient({
    swap_message_hides: { insert: { data: { message_id: "message-id" }, error: null } },
    swap_conversation_hides: { upsert: { data: { swap_request_id: "request-id" }, error: null } },
    swap_messages: { delete: { data: { id: "message-id" }, error: null } }
  });
  const backend = createBackend(client);

  await backend.hideSwapConversation("request-id", "member-id");
  await backend.hideSwapMessage("message-id", "member-id");
  await backend.unsendSwapMessage("message-id", "member-id");

  assert.equal(calls.find((call) => call.table === "swap_conversation_hides" && call.operation === "upsert").operation, "upsert");
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find((call) => call.table === "swap_message_hides" && call.operation === "insert").values)), {
    message_id: "message-id",
    user_id: "member-id"
  });
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find((call) => call.table === "swap_messages" && call.operation === "delete").filters)), [
    ["eq", "id", "message-id"],
    ["eq", "sender_id", "member-id"]
  ]);
});

test("message loading excludes messages hidden for the current signed-in participant", async () => {
  const { client } = createQueryClient({
    swap_messages: {
      select: {
        data: [
          { id: "visible", created_at: "2026-12-25T12:02:00Z" },
          { id: "hidden", created_at: "2026-12-25T12:01:00Z" }
        ],
        error: null
      }
    },
    swap_message_hides: { select: { data: [{ message_id: "hidden" }], error: null } }
  });
  const backend = createBackend(client);

  const messages = await backend.loadSwapMessages("request-id");

  assert.deepEqual(messages.map((entry) => entry.id), ["visible"]);
});

test("message inbox uses one batched database function and maps latest-message state", async () => {
  const { client, calls } = createQueryClient({
    rpc: {
      get_message_inbox: {
        data: [{
          id: "request-id",
          requester_id: "member-id",
          receiver_id: "peer-id",
          learn_skill_id: "design",
          teach_skill_id: "writing",
          status: "accepted",
          accepted_at: "2026-12-25T12:00:00Z",
          created_at: "2026-12-25T11:00:00Z",
          peer_name: "Peer",
          latest_message: {
            id: "message-id",
            sender_id: "peer-id",
            body: "Hidden text",
            created_at: "2026-12-25T12:05:00Z"
          },
          latest_message_hidden: true,
          unread_count: 2,
          blocked_by_me: true
        }],
        error: null
      }
    }
  });
  const backend = createBackend(client);
  const inbox = await backend.loadMessageInbox("member-id", [
    { id: "design", title: "Design" },
    { id: "writing", title: "Writing" }
  ]);
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].peerName, "Peer");
  assert.equal(inbox[0].blockedByMe, true);
  assert.equal(inbox[0].latestMessage.body, "Message hidden for you.");
  assert.equal(inbox[0].unreadCount, 2);
  assert.equal(calls.filter((call) => call.operation === "rpc" && call.name === "get_message_inbox").length, 1);
  assert.equal(calls.filter((call) => call.table).length, 0);

  const hiddenBackend = createBackend(createQueryClient({
    rpc: { get_message_inbox: { data: [], error: null } }
  }).client);
  const hiddenInbox = await hiddenBackend.loadMessageInbox("member-id", [
    { id: "design", title: "Design" },
    { id: "writing", title: "Writing" }
  ]);
  assert.equal(hiddenInbox.length, 0);
});

test("blocking and reporting validate input and persist scoped safety records", async () => {
  const { client, calls } = createQueryClient({
    swap_user_blocks: { insert: { data: { blocked_user_id: "peer-id" }, error: null } },
    swap_message_reports: { insert: { data: { id: "report-id" }, error: null } }
  });
  const previousFetch = global.fetch;
  let reportRequest;
  global.fetch = async (url, options) => {
    assert.equal(String(url), "https://skillex-hydev.netlify.app/.netlify/functions/report-message");
    reportRequest = { url: String(url), options };
    return {
      ok: true,
      status: 201,
      async json() {
        return { report: { id: "report-id" } };
      }
    };
  };
  const backend = createBackend(client, global.fetch);

  try {
    await backend.setSwapUserBlock("member-id", "peer-id", true);
    const report = await backend.reportSwapUser({
      reporterId: "member-id",
      reportedUserId: "peer-id",
      requestId: "request-id",
      messageId: "message-id",
      reason: "harassment",
      details: "  Context to review.  "
    });

    assert.equal(report.id, "report-id");
    assert.equal(reportRequest.options.headers.Authorization, "Bearer test-member-token");
    assert.deepEqual(JSON.parse(reportRequest.options.body), {
      reporterId: "member-id",
      reportedUserId: "peer-id",
      requestId: "request-id",
      messageId: "message-id",
      reason: "harassment",
      details: "Context to review."
    });
    assert.deepEqual(JSON.parse(JSON.stringify(calls.find((call) => call.table === "swap_user_blocks" && call.operation === "insert").values)), {
      blocker_id: "member-id",
      blocked_user_id: "peer-id"
    });
    assert.equal(calls.some((call) => call.table === "swap_message_reports"), false);
    await assert.rejects(
      backend.reportSwapUser({ reporterId: "member-id", reportedUserId: "peer-id", requestId: "request-id", reason: "invalid" }),
      /Choose a valid report reason/
    );
  } finally {
    global.fetch = previousFetch;
  }
});

test("profile photos are resized and encoded as WebP before storage when browser encoding is available", async () => {
  const { File } = require("node:buffer");
  const uploads = [];
  const client = {
    from(table) {
      assert.equal(table, "profiles");
      return {
        update(values) {
          assert.equal(values.avatar_path, "member-id/avatar-test-id.webp");
          return this;
        },
        async eq(column, value) {
          assert.deepEqual([column, value], ["id", "member-id"]);
          return { data: [], error: null };
        }
      };
    },
    storage: {
      from(bucket) {
        assert.equal(bucket, "avatars");
        return {
          async upload(path, file, options) {
            uploads.push({ path, file, options });
            return { data: { path }, error: null };
          }
        };
      }
    }
  };
  const backend = createBackend(client, global.fetch, {
    File,
    async createImageBitmap() {
      return { width: 2048, height: 1024, close() {} };
    },
    document: {
      createElement(tag) {
        assert.equal(tag, "canvas");
        return {
          width: 0,
          height: 0,
          getContext() {
            return { drawImage() {} };
          },
          toBlob(callback, type) {
            callback(new Blob(["small webp"], { type }));
          }
        };
      }
    }
  });

  const source = new File([new Uint8Array(1000)], "source.png", { type: "image/png" });
  const path = await backend.uploadAvatar("member-id", source);

  assert.equal(path, "member-id/avatar-test-id.webp");
  assert.equal(uploads[0].file.type, "image/webp");
  assert.ok(uploads[0].file.size < source.size);
  assert.equal(uploads[0].options.contentType, "image/webp");
});

test("requesters can dismiss each accepted-request notification only once", async () => {
  const firstId = "11111111-1111-4111-8111-111111111111";
  const secondId = "22222222-2222-4222-8222-222222222222";
  const { client, calls } = createQueryClient({
    swap_requests: { update: { data: [{ id: firstId }, { id: secondId }], error: null } }
  });
  const backend = createBackend(client);

  assert.deepEqual(await backend.markSwapAcceptanceSeen([firstId, secondId], "requester-id"), [firstId, secondId]);
  const updateCall = calls.find((call) => call.operation === "update");
  assert.ok(Number.isFinite(Date.parse(updateCall.values.requester_acceptance_seen_at)));
  assert.deepEqual(JSON.parse(JSON.stringify(updateCall.filters)), [
    ["in", "id", [firstId, secondId]],
    ["eq", "requester_id", "requester-id"],
    ["is", "requester_acceptance_seen_at", null]
  ]);
});

test("missing messaging migration reports its exact setup step", async () => {
  const { client } = createQueryClient({
    swap_messages: {
      select: {
        data: null,
        error: { code: "PGRST205", message: "Could not find table public.swap_messages in the schema cache" }
      }
    }
  });
  const backend = createBackend(client);

  await assert.rejects(
    backend.loadSwapMessages("request-id"),
    /20261225202800_in_site_messages\.sql/
  );
});

test("missing message-safety migration reports a clear user-facing problem", async () => {
  const { client } = createQueryClient({
    rpc: {
      get_message_inbox: {
        data: null,
        error: { code: "PGRST202", message: "Could not find the function public.get_message_inbox in the schema cache" }
      }
    }
  });
  const backend = createBackend(client);

  await assert.rejects(
    backend.loadMessageInbox("member-id", []),
    (error) => {
      assert.equal(
        error.message,
        "In-site messaging is not set up yet. Apply supabase/migrations/20261226190000_query_indexes_and_batch_operations.sql to the Skillex Supabase project."
      );
      assert.match(error.cause.message, /get_message_inbox/);
      assert.match(error.message, /20261226190000_query_indexes_and_batch_operations\.sql/);
      return true;
    }
  );
});

test("messaging is protected by accepted-request participant policies and wired into navigation", () => {
  const root = path.join(__dirname, "..");
  const migration = fs.readFileSync(path.join(root, "supabase", "migrations", "20261225202800_in_site_messages.sql"), "utf8");
  const app = fs.readFileSync(path.join(root, "js", "script.js"), "utf8");
  const navigation = fs.readFileSync(path.join(root, "js", "navigation.js"), "utf8");
  const page = fs.readFileSync(path.join(root, "messages.html"), "utf8");

  assert.match(migration, /sender_id = \(select auth\.uid\(\)\)/);
  assert.match(migration, /request\.status = 'accepted'/);
  assert.match(migration, /request\.accepted_at is not null/);
  assert.match(migration, /Recipients can mark messages read/);
  assert.match(migration, /Only the requester can dismiss an accepted exchange notification/);
  assert.match(app, /"messages\.html"\]/);
  assert.match(app, /"messages\.html",\s*"profile\.html"/);
  assert.match(app, /if \(status === "accepted"\) navigateTo\(`messages\.html\?requestId=/);
  assert.match(navigation, /href="messages\.html" data-auth="member-only"/);
  assert.match(page, /id="messages-compose"/);
  assert.match(page, /id="messages-search"/);
});

test("message safety controls keep deletes private, limit unsend, and block new contact server-side", () => {
  const root = path.join(__dirname, "..");
  const migration = fs.readFileSync(path.join(root, "supabase", "migrations", "20261225220000_message_safety_controls.sql"), "utf8");
  const app = fs.readFileSync(path.join(root, "js", "script.js"), "utf8");
  const backend = fs.readFileSync(path.join(root, "js", "backend.js"), "utf8");
  const page = fs.readFileSync(path.join(root, "messages.html"), "utf8");
  const styles = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");

  assert.match(migration, /create table public\.swap_conversation_hides/);
  assert.match(migration, /create table public\.swap_message_hides/);
  assert.match(migration, /create table public\.swap_user_blocks/);
  assert.match(migration, /create table public\.swap_message_reports/);
  assert.match(migration, /created_at >= pg_catalog\.now\(\) - interval '15 minutes'/);
  assert.match(migration, /before insert on public\.swap_requests[\s\S]*?prevent_blocked_swap_request/);
  assert.match(migration, /not public\.swap_pair_is_blocked/);
  assert.match(app, /New message from \$\{request\?\.peerName/);
  assert.match(app, /backend\.hideSwapConversation/);
  assert.match(app, /backend\.hideSwapMessage/);
  assert.match(app, /backend\.unsendSwapMessage/);
  assert.match(app, /backend\.setSwapUserBlock/);
  assert.match(app, /backend\.reportSwapUser/);
  assert.match(page, /messages-report-dialog/);
  assert.match(page, /messages-confirm-dialog/);
  assert.ok(page.indexOf('id="messages-page-status"') < page.indexOf("</aside>"));
  assert.match(styles, /\.messages-page-status \{[^}]*overflow-wrap: anywhere;/);
  assert.match(app, /pageStatus\.textContent = getUserFacingError\(error, "We couldn’t load your conversations\. Refresh and try again\."\);\s*list\.replaceChildren\(\);/);
  assert.match(styles, /\.messages-search \{[^}]*flex-direction: row/);
});

test("public onboarding requests access instead of creating an account", () => {
  const backend = createBackend({ auth: { signUp: () => assert.fail("public sign-up must not be called") } });
  assert.equal(backend.signUp, undefined);
  const root = path.join(__dirname, "..");
  const requestPage = fs.readFileSync(path.join(root, "signup.html"), "utf8");
  const app = fs.readFileSync(path.join(root, "js", "script.js"), "utf8");
  assert.match(app, /link\.hidden = !isLoggedIn && !isPrimaryLink && !isMenuLink/);
  const navigation = fs.readFileSync(path.join(root, "js", "navigation.js"), "utf8");
  const accessRequests = fs.readFileSync(path.join(root, "netlify", "functions", "access-requests.js"), "utf8");
  const contactPage = fs.readFileSync(path.join(root, "contact.html"), "utf8");
  assert.match(requestPage, /id="access-request-form" name="account-access-request"/);
  assert.doesNotMatch(requestPage, /data-netlify|form-name/);
  assert.match(requestPage, /name="privacy-and-terms-consent" value="accepted" required/);
  assert.doesNotMatch(requestPage, /name="interests"/);
  assert.match(requestPage, /href="privacy\.html" target="_blank"/);
  assert.match(requestPage, /href="terms\.html" target="_blank"/);
  assert.match(requestPage, /id="access-request-state"/);
  assert.match(requestPage, /id="access-request-share-link"/);
  assert.match(requestPage, /id="copy-access-request-link"/);
  assert.match(requestPage, /<details class="access-request-manage">/);
  assert.match(requestPage, /id="refresh-access-request" type="button">Refresh status/);
  assert.match(requestPage, /id="access-request-email-form"/);
  assert.match(requestPage, /id="start-another-access-request"/);
  assert.match(app, /function createAccessRequestToken\(\)/);
  assert.match(accessRequests, /request_token_hash/);
  assert.match(app, /function updateAccessRequestNavigation\(/);
  assert.match(app, /if \(!request\?\.token \|\| request\.status === "sending"\)/);
  assert.match(app, /link\.hidden = isLoggedIn \|\| Boolean\(accessRequest\?\.token\)/);
  assert.match(app, /function refreshAccessRequestStatus\(/);
  assert.match(app, /navigator\.clipboard\.writeText\(linkInput\.value\)/);
  assert.match(app, /function callAccessRequestFunction\(/);
  assert.match(app, /action: "update-email"/);
  assert.match(app, /navigateTo\(`signup\.html#request=/);
  assert.match(app, /insertBefore\(link, nav\.children\[1\] \|\| null\)/);
  assert.match(app, /link\.textContent = request\.status === "pending" \? "Verifying" : statusLabel/);
  assert.match(app, /link\.setAttribute\("aria-label", `Access request status: \$\{statusLabel\}`\)/);
  assert.match(navigation, /"skill\.html": "browse\.html"/);
  assert.match(navigation, /"privacy\.html": "index\.html"/);
  assert.match(navigation, /"terms\.html": "index\.html"/);
  assert.match(navigation, /window\.scrollTo\(0, 0\)/);
  assert.match(app, /function handleAccessRequestSubmit\(event\)/);
  assert.match(accessRequests, /requestId/);
  assert.match(accessRequests, /status: "in\.\(invited,completed\)"/);
  assert.doesNotMatch(app, /submitAccessRequestNotification|Netlify team notification/);
  assert.doesNotMatch(contactPage, /name="subject"|contact-subject/);
  assert.doesNotMatch(contactPage, /privacy\.html|data-netlify/);
  const aboutPage = fs.readFileSync(path.join(root, "about.html"), "utf8");
  assert.doesNotMatch(aboutPage, />Join Now</);
  assert.doesNotMatch(app, /backend\.signUp/);
});

test("access request endpoint validates consent and stores only a hashed status token", async () => {
  const { handler } = require("../netlify/functions/access-requests.js");
  const previousEnvironment = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY
  };
  const previousFetch = global.fetch;
  const databaseCalls = [];
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-test";
  process.env.SUPABASE_PUBLISHABLE_KEY = "publishable-test";
  global.fetch = async (url, options) => {
    databaseCalls.push({ url: String(url), options });
    if (options.method === "PATCH") {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify([{ name: "Test User", email: "updated@example.com", status: "pending" }])
      };
    }
    const urlText = String(url);
    const isEmailLookup = urlText.includes("select=id%2Cname%2Cemail%2Cstatus");
    const isRequestLookup = urlText.includes("select=name%2Cemail%2Cstatus%2Ccreated_at");
    const payload = isEmailLookup
      ? [{ id: "request-id", name: "Test User", email: "test@example.com", status: "pending" }]
      : isRequestLookup
        ? [{ name: "Test User", email: "test@example.com", status: "pending", created_at: "2026-01-01T00:00:00Z" }]
        : "";
    return { ok: true, status: isEmailLookup || isRequestLookup ? 200 : 201, text: async () => JSON.stringify(payload) };
  };
  try {
    const invalid = await handler({
      httpMethod: "POST",
      body: JSON.stringify({
        name: "Test User",
        email: "test@example.com",
        interests: "Learn design",
        consent: false,
        requestToken: "a".repeat(43)
      })
    });
    assert.equal(invalid.statusCode, 400);
    assert.equal(databaseCalls.length, 0);

    const oversized = await handler({
      httpMethod: "POST",
      body: "x".repeat(8193)
    });
    assert.equal(oversized.statusCode, 413);
    assert.equal(databaseCalls.length, 0);

    const accepted = await handler({
      httpMethod: "POST",
      body: JSON.stringify({
        name: "Test User",
        email: "test@example.com",
        interests: "Learn design",
        consent: true,
        requestToken: "a".repeat(43)
      })
    });
    assert.equal(accepted.statusCode, 201);
    assert.equal(JSON.parse(accepted.body).status, "pending");
    const inserted = JSON.parse(databaseCalls[0].options.body);
    assert.equal(inserted.request_token_hash, require("node:crypto").createHash("sha256").update("a".repeat(43)).digest("hex"));
    assert.equal(inserted.request_token_hash.includes("a".repeat(43)), false);
    assert.match(databaseCalls[0].options.headers.Prefer, /resolution=ignore-duplicates/);

    const updated = await handler({
      httpMethod: "POST",
      body: JSON.stringify({
        action: "update-email",
        requestToken: "a".repeat(43),
        email: "updated@example.com"
      })
    });
    assert.equal(updated.statusCode, 200);
    assert.equal(JSON.parse(updated.body).email, "updated@example.com");
    assert.equal(databaseCalls.at(-1).options.method, "PATCH");

    const spam = await handler({
      httpMethod: "POST",
      body: JSON.stringify({
        name: "Test User",
        email: "test@example.com",
        interests: "Learn design",
        consent: true,
        botField: "spam",
        requestToken: "b".repeat(43)
      })
    });
    assert.equal(spam.statusCode, 400);
    assert.equal(databaseCalls.length, 4);
  } finally {
    global.fetch = previousFetch;
    for (const [key, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("static internal links resolve to existing pages and in-page targets", () => {
  const root = path.join(__dirname, "..");
  const pages = fs.readdirSync(root).filter((file) => file.endsWith(".html"));

  for (const page of pages) {
    const html = fs.readFileSync(path.join(root, page), "utf8");
    const pageIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => id));
    const anchors = [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)];

    for (const [, href] of anchors) {
      if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(href)) continue;
      const [pathAndQuery, fragment] = href.split("#", 2);
      const relativePath = pathAndQuery.split("?")[0];
      const targetPage = relativePath
        ? path.posix.normalize(path.posix.join(path.posix.dirname(page), relativePath))
        : page;
      const targetHtml = path.join(root, targetPage);

      if (targetPage.endsWith(".html")) {
        assert.ok(fs.existsSync(targetHtml), `${page} links to missing page ${href}`);
      }

      if (!fragment || fragment === "new-request" || fragment.startsWith("request=")) continue;
      const targetHtmlSource = targetPage.endsWith(".html")
        ? fs.readFileSync(targetHtml, "utf8")
        : html;
      const targetIds = targetPage === page
        ? pageIds
        : new Set([...targetHtmlSource.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => id));
      assert.ok(targetIds.has(fragment), `${page} links to missing target ${href}`);
    }
  }
});

test("match ranking includes any shared selected skill and prioritizes reciprocal exchanges", () => {
  const backend = createBackend({ auth: {} });
  const entries = [
    { user_id: "reciprocal", name: "Riley", bio: "", skill_id: "python", intent: "teach" },
    { user_id: "reciprocal", name: "Riley", bio: "", skill_id: "design", intent: "learn" },
    { user_id: "one-way", name: "Alex", bio: "", skill_id: "python", intent: "teach" },
    { user_id: "shared-only", name: "Sam", bio: "", skill_id: "python", intent: "learn" },
    { user_id: "unrelated", name: "Taylor", bio: "", skill_id: "photography", intent: "teach" }
  ];

  const matches = JSON.parse(JSON.stringify(backend.rankMatches(entries, "python", "design")));

  assert.deepEqual(matches.map(({ id, score, matchedSkills }) => ({ id, score, matchedSkills })), [
    { id: "reciprocal", score: 3, matchedSkills: ["python", "design"] },
    { id: "one-way", score: 2, matchedSkills: ["python"] },
    { id: "shared-only", score: 1, matchedSkills: ["python"] }
  ]);
});

test("match ranking compares custom skills without losing their display names", () => {
  const backend = createBackend({ auth: {} });
  const entries = [
    { user_id: "reciprocal", name: "Riley", bio: "", skill_id: null, custom_skill: "React Native", intent: "teach" },
    { user_id: "reciprocal", name: "Riley", bio: "", skill_id: null, custom_skill: "Design systems", intent: "learn" },
    { user_id: "one-way", name: "Alex", bio: "", skill_id: null, custom_skill: "react native", intent: "teach" },
    { user_id: "unrelated", name: "Sam", bio: "", skill_id: null, custom_skill: "Photography", intent: "teach" }
  ];

  const matches = JSON.parse(JSON.stringify(backend.rankMatches(entries,
    { skillId: "", customSkill: "React Native" },
    { skillId: "", customSkill: "Design systems" })));

  assert.deepEqual(matches.map(({ id, score, matchedSkills }) => ({ id, score, matchedSkills })), [
    { id: "reciprocal", score: 3, matchedSkills: ["React Native", "Design systems"] },
    { id: "one-way", score: 2, matchedSkills: ["react native"] }
  ]);
});

test("custom and catalogue profile skills persist through the existing skill records", async () => {
  const calls = [];
  const responsesByIntent = {
    learn: [
      { id: "python-row", skill_id: "python", custom_skill: null },
      { id: "old-custom-row", skill_id: null, custom_skill: "Old skill" }
    ],
    teach: []
  };
  const client = {
    auth: {},
    from(table) {
      let operation = "select";
      let intent = "";
      let values;
      const filters = [];
      const query = {
        select(columns) {
          calls.push({ table, operation, columns });
          return this;
        },
        eq(column, value) {
          filters.push(["eq", column, value]);
          if (column === "intent") intent = value;
          return this;
        },
        in(column, entries) {
          filters.push(["in", column, entries]);
          return this;
        },
        delete() {
          operation = "delete";
          return this;
        },
        insert(entries) {
          operation = "insert";
          values = entries;
          return this;
        },
        then(resolve, reject) {
          calls.push({ table, operation, filters, values });
          const data = operation === "select" ? responsesByIntent[intent] : [];
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        }
      };
      return query;
    }
  };
  const backend = createBackend(client);

  await backend.saveProfileSkills("member-1", "Python, React Native", "Photography", [
    { id: "python", title: "Python" }
  ]);

  assert.ok(calls.some((call) => call.table === "profile_skills" && call.operation === "delete"
    && call.filters.some(([, column, ids]) => column === "id" && ids.includes("old-custom-row"))));
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find((call) => call.operation === "insert").values)), [{
    skill_id: null,
    custom_skill: "React Native",
    intent: "learn",
    user_id: "member-1"
  }]);
});

test("custom skills in swap requests use the custom-skill request fields", async () => {
  const { client, calls } = createQueryClient({
    swap_requests: { insert: { data: { id: "request-1" }, error: null } }
  });
  const backend = createBackend(client);

  await backend.createSwapRequest({
    requesterId: "member-1",
    receiverId: "peer-1",
    learnSkillId: null,
    teachSkillId: "python",
    learnCustomSkill: "React Native",
    teachCustomSkill: "",
    message: "Let's practise."
  });

  const insert = calls.find((call) => call.table === "swap_requests" && call.operation === "insert");
  assert.deepEqual(JSON.parse(JSON.stringify(insert.values)), {
    requester_id: "member-1",
    receiver_id: "peer-1",
    learn_skill_id: null,
    teach_skill_id: "python",
    learn_custom_skill: "React Native",
    teach_custom_skill: null,
    message: "Let's practise.",
    status: "requested"
  });
});

test("exchange request notifications load only the signed-in member's requests and peer names", async () => {
  const { client, calls } = createQueryClient({
    swap_requests: {
      select: {
        data: [{
          id: "request-1",
          requester_id: "member-1",
          receiver_id: "peer-1",
          learn_skill_id: "python",
          teach_skill_id: "design",
          message: "Let's exchange.",
          status: "requested",
          created_at: "2026-11-11T12:00:00Z"
        }],
        error: null
      }
    },
    profiles: { select: { data: [{ id: "peer-1", display_name: "Rae" }], error: null } }
  });
  const backend = createBackend(client);

  const requests = await backend.loadSwapRequests("member-1", [
    { id: "python", title: "Python" },
    { id: "design", title: "Design" }
  ]);

  assert.deepEqual(JSON.parse(JSON.stringify(requests)), [{
    id: "request-1",
    requesterId: "member-1",
    receiverId: "peer-1",
    peerId: "peer-1",
    peerName: "Rae",
    learnSkill: "Python",
    teachSkill: "Design",
    learnSkillId: "python",
    teachSkillId: "design",
    message: "Let's exchange.",
    status: "requested",
    createdAt: "2026-11-11T12:00:00Z"
  }]);
  assert.ok(calls.some((call) => call.table === "swap_requests"
    && call.filters?.some(([, expression]) => expression === "requester_id.eq.member-1,receiver_id.eq.member-1")));
});

test("backend operations surface Supabase errors", async () => {
  const failure = new Error("request rejected");
  const backend = createBackend({
    auth: {
      signInWithPassword: async () => ({ data: null, error: failure })
    }
  });

  await assert.rejects(backend.signIn("learner@example.com", "password"), failure);
});

test("missing custom-skill schema reports the migration required to fix it", async () => {
  const client = {
    auth: {},
    from() {
      return {
        select() { return this; },
        eq() { return this; },
        then(resolve, reject) {
          return Promise.resolve({
            data: null,
            error: Object.assign(new Error("column profile_skills.custom_skill does not exist"), { code: "42703" })
          }).then(resolve, reject);
        }
      };
    }
  };
  const backend = createBackend(client);

  await assert.rejects(backend.loadProfileSkills("member-1"), {
    message: /Apply supabase\/migrations\/20261115120000_support_custom_swap_skills\.sql/
  });
});

test("backend sends password reset links and updates passwords", async () => {
  const calls = [];
  const backend = createBackend({
    auth: {
      resetPasswordForEmail: async (email, options) => {
        calls.push({ operation: "reset", email, options });
        return { data: {}, error: null };
      },
      updateUser: async (values) => {
        calls.push({ operation: "update", values });
        return { data: { user: { id: "member-1" } }, error: null };
      }
    }
  });

  await backend.sendPasswordReset("learner@example.com", "https://skillex-hydev.netlify.app/reset-password.html");
  await backend.updatePassword("a-strong-password");

  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    {
      operation: "reset",
      email: "learner@example.com",
      options: { redirectTo: "https://skillex-hydev.netlify.app/reset-password.html" }
    },
    { operation: "update", values: { password: "a-strong-password" } }
  ]);
});

test("saved skills sync through one authenticated replacement call", async () => {
  const { client, calls } = createQueryClient();
  const backend = createBackend(client);

  await backend.replaceSavedSkills("member-1", ["keep", "add"]);

  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{
    operation: "rpc",
    name: "replace_saved_skills",
    args: { p_skill_ids: ["keep", "add"] }
  }]);
});

test("imported learning progress replaces all rows with one batch call", async () => {
  const { client, calls } = createQueryClient();
  const backend = createBackend(client);
  await backend.replaceLearningProgress("member-1", {
    keep: { completedLessons: ["Lesson"], activeLesson: "Lesson", notes: "note" }
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "replace_learning_progress");
  assert.equal(calls[0].args.p_progress[0].skill_id, "keep");
  assert.deepEqual(calls[0].args.p_progress[0].completed_lessons, ["Lesson"]);
});

test("curated SQL migration preserves authored course lessons", async () => {
  const { skillCatalog } = await import("../js/data.js");
  const sql = fs.readFileSync(path.join(__dirname, "..", "supabase", "migrations", "20261110230000_curated_course_content.sql"), "utf8");
  const values = sql.match(/from \(values\n([\s\S]*?)\n\) as course/)?.[1];
  assert.ok(values, "expected the migration to contain a course values list");
  const rows = [...values.matchAll(/^\s*\('([^']+)', '((?:''|[^'])*)'::jsonb\),?$/gm)];
  assert.equal(rows.length, skillCatalog.length);

  for (const [, id, escapedJson] of rows) {
    const source = skillCatalog.find((skill) => skill.id === id);
    assert.ok(source, `unexpected course ${id}`);
    const { id: _id, title: _title, category: _category, description: _description, ...expectedContent } = source;
    assert.deepEqual(JSON.parse(escapedJson.replaceAll("''", "'")), expectedContent);
    assert.ok(expectedContent.lessonDetails.length >= 7, `${id} should retain its detailed lesson content`);
  }
});

test("site pages consistently load the backend and use the Skillex origin", () => {
  const root = path.join(__dirname, "..");
  const pages = fs.readdirSync(root).filter((file) => file.endsWith(".html") && file !== "hydev.html");
  assert.ok(pages.length > 0);

  for (const page of pages) {
    const html = fs.readFileSync(path.join(root, page), "utf8");
    assert.match(html, /href="css\/style\.css"/, page);
    assert.match(html, /https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2/ , page);
    assert.match(html, /js\/supabase-config\.js/ , page);
    assert.match(html, /js\/backend\.js/ , page);
    assert.match(html, /js\/theme-init\.js/ , page);
    assert.match(html, /js\/navigation\.js/ , page);
    assert.match(html, /rel="canonical" href="https:\/\/skillex-hydev\.netlify\.app/ , page);
    const cmsKeys = [...html.matchAll(/data-cms-key="([^"]+)"/g)].map(([, key]) => key);
    assert.equal(new Set(cmsKeys).size, cmsKeys.length, `${page} must use unique CMS field keys`);
  }

  const homepage = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(homepage, /name="google-site-verification" content="KygdRzP9SjeJACyAkETodHC9Zl6L5okWZuWyTA2SWU0"/);
  assert.doesNotMatch(homepage, /1\.2k\+|4\.2\/5|student rating|100\+ student-led skills/i);
  assert.doesNotMatch(homepage, /trading every day|students nearby|Book sessions/i);
  assert.match(homepage, /id="home-access-request-form"/);
  assert.match(homepage, /id="home-access-request-email" name="email" type="email"/);
  assert.match(homepage, /id="home-access-request-consent" type="checkbox" name="privacy-and-terms-consent"/);
  const homeAccessForm = homepage.match(/<form class="home-access-request-form" id="home-access-request-form">([\s\S]*?)<\/form>/)?.[1];
  assert.ok(homeAccessForm, "the homepage access form should exist");
  assert.doesNotMatch(homeAccessForm, /class="home-access-request-form__name"/);
  assert.ok(
    homeAccessForm.indexOf("home-access-request-email") < homeAccessForm.indexOf("home-access-request-name"),
    "the email field should appear before the name field"
  );
  const nameRow = homeAccessForm.match(/<div class="home-access-request-form__name-row">([\s\S]*?)<\/div>/)?.[1];
  assert.ok(nameRow, "the name and invitation action should share the final form row");
  assert.ok(
    nameRow.indexOf('name="name"') < nameRow.indexOf('type="submit"'),
    "the invitation action should follow the name input"
  );

  const contact = fs.readFileSync(path.join(root, "contact.html"), "utf8");
  assert.match(contact, /name="contact"/);
  assert.doesNotMatch(contact, /privacy\.html|data-netlify/);
  assert.doesNotMatch(contact, /aliyujaxuli@gmail\.com|hydeveco@gmail\.com|mailto:/);
  const adminPage = fs.readFileSync(path.join(root, "hydev.html"), "utf8");
  assert.match(adminPage, /name="robots" content="noindex, nofollow"/);
  assert.doesNotMatch(adminPage, /js\/navigation\.js|js\/script\.js/);
  assert.doesNotMatch(pages.map((file) => fs.readFileSync(path.join(root, file), "utf8")).join("\n"), /hydev\.html/);
  assert.equal(fs.existsSync(path.join(root, "admin.html")), false);
  assert.match(fs.readFileSync(path.join(root, "_redirects"), "utf8"), /^\/hydev\s+\/hydev\.html\s+200$/m);
  const docs = ["README.md", "APP_README.md"]
    .map((file) => fs.readFileSync(path.join(root, file), "utf8"))
    .join("\n");
  assert.doesNotMatch(docs, /\/(?:admin|hydev)(?:\.html)?(?:\s|$)|hydev\.html/i);

  const app = fs.readFileSync(path.join(root, "js", "script.js"), "utf8");
  assert.match(app, /function showToast\(/);
  assert.match(app, /savePendingToast\("Welcome back\. You are now signed in\."/);
  assert.match(app, /backend\.rankMatches\(entries, learnSkill, teachSkill\)/);
  assert.match(app, /No users yet\. Start your own group/);
  assert.match(app, /Your post was shared with the community/);
  assert.match(app, /link\.style\.display = isLoggedIn \? "none" : ""/);
  assert.match(app, /function setThemePreference\(preference\)/);
  assert.match(app, /function exportUserData\(\)/);
  assert.match(app, /function validateUserBackup\(backup, user\)/);
  assert.match(app, /fetch\("\/\.netlify\/functions\/contact"/);
  assert.match(app, /function attachFormDrafts\(\)/);
  assert.match(app, /sessionStorage\.setItem\(getFormDraftKey\(form\)/);
  assert.match(app, /function initializeSwapNotifications\(enabled = true\)/);
  assert.match(app, /setInterval\(refreshSwapNotifications, 60000\)/);
  assert.match(app, /function updateSwapRequestBadge\(requests\)/);
  assert.match(app, /window\.__SKILLEX_USER_DATA_CACHE/);
  assert.doesNotMatch(app, /name: "Aliyu", skill: "HTML & CSS"/);
  assert.doesNotMatch(app, /name: "Mina", skill: "JavaScript"/);
  assert.doesNotMatch(app, /name: "Sara", skill: "UI\/UX Design"/);
  assert.doesNotMatch(app, /Matching mentors/);
  assert.match(app, /Use your profile skills to connect with real Skillex members/);

  const backend = fs.readFileSync(path.join(root, "js", "backend.js"), "utf8");
  assert.match(backend, /window\.__SKILLEX_COURSES_CACHE/);
  assert.match(backend, /window\.__SKILLEX_PROFILE_CACHE/);

  const settings = fs.readFileSync(path.join(root, "settings.html"), "utf8");
  const settingsNavigation = settings.match(/<nav class="settings-nav"[\s\S]*?<\/nav>/)?.[0];
  assert.ok(settingsNavigation);
  assert.match(settingsNavigation, /settings-nav__group-title/);
  assert.doesNotMatch(settingsNavigation, /<a\b/);
  assert.match(settings, /id="export-data"/);
  assert.match(settings, /id="import-data"/);
  assert.match(settings, /id="password-change-form"/);
  assert.match(settings, /id="security-settings"/);
  assert.match(settings, /id="logout-btn"/);
  assert.match(settings, /id="settings-reset-password"/);
  assert.match(settings, /id="theme-system" name="theme" type="radio" value="system" checked/);
  assert.match(settings, /id="theme-light" name="theme" type="radio" value="light"/);
  assert.match(settings, /id="theme-dark" name="theme" type="radio" value="dark"/);
  assert.doesNotMatch(settings, /id="theme-preference"[^>]*type="range"/);
  assert.match(settings, /<nav class="settings-nav-mobile" aria-label="Settings sections">/);
  assert.match(settings, /id="theme-current-value"/);
  assert.match(settings, /id="swap-notifications"/);
  assert.match(settings, /id="reduce-motion"/);
  assert.match(settings, /id="install-app"/);
  assert.match(settings, /id="app-install-dialog"/);
  assert.match(settings, /id="close-app-install-dialog"/);
  assert.match(settings, /id="app-install-status" role="status"/);
  assert.match(settings, /id="check-app-update"/);
  assert.match(settings, /id="app-update-status" role="status"/);
  assert.match(settings, /id="app-update-dialog"/);
  assert.match(settings, /id="keep-current-version"/);
  assert.match(settings, /id="apply-app-update"/);
  assert.match(settings, /id="delete-account-dialog"/);
  assert.match(settings, /id="delete-account-form"/);
  assert.match(settings, /pattern="DELETE"/);
  const lifecycle = fs.readFileSync(path.join(root, "js", "app-lifecycle.js"), "utf8");
  assert.match(lifecycle, /beforeinstallprompt/);
  assert.match(lifecycle, /No updates available/);
  assert.match(lifecycle, /registration\.update\(\)/);
  assert.match(lifecycle, /skillex-update-dismissed-version/);
  assert.match(lifecycle, /button\.textContent = "Install Skillex"/);
  assert.match(lifecycle, /One-tap install is unavailable in this browser/);
  assert.match(settings, /<script src="js\/settings-navigation\.js"><\/script>/);
  const quickNavigationSource = fs.readFileSync(path.join(root, "js", "navigation.js"), "utf8");
  assert.match(quickNavigationSource, /class="quick-nav__more"[^>]*aria-expanded="false"/);
  assert.match(quickNavigationSource, /data-mobile-primary href="index\.html"/);
  const serviceWorker = fs.readFileSync(path.join(root, "service-worker.js"), "utf8");
  assert.match(serviceWorker, /SKIP_WAITING/);
  assert.match(serviceWorker, /js\/app-version\.js/);
  const manifest = fs.readFileSync(path.join(root, "site.webmanifest"), "utf8");
  assert.match(manifest, /"start_url": "\.\/index\.html"/);
  assert.match(manifest, /"scope": "\.\/"/);
  assert.match(app, /async function handleDeleteAccountSubmit\(event\)/);
  assert.match(app, /backend\.deleteAccount\(password, user\.id\)/);
  const home = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(home, /id="home-exchange-board"/);
  assert.match(home, /class="section cta-section home-join-section" data-auth="guest-home-cta"/);
  assert.match(app, /document\.querySelectorAll\('\[data-auth="guest-home-cta"\]'\)\.forEach\(\(section\) => \{\s*section\.hidden = isLoggedIn;/);
  assert.match(app, /link\.textContent = "Request invitation"/);
  const authStyles = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");
  assert.match(authStyles, /\[data-auth="request-access"\]\[hidden\]/);
  assert.match(authStyles, /\[data-auth="guest-home-cta"\]\[hidden\]/);

  const privacy = fs.readFileSync(path.join(root, "privacy.html"), "utf8");
  assert.match(privacy, /Privacy Policy/);
  assert.match(privacy, /private Supabase table/);
  assert.match(privacy, /Gmail/);
  assert.doesNotMatch(privacy, /Netlify Forms/);
  assert.doesNotMatch(privacy, /aliyujaxuli@gmail\.com|hydeveco@gmail\.com|mailto:/);
  const terms = fs.readFileSync(path.join(root, "terms.html"), "utf8");
  assert.match(terms, /Terms and Conditions/);
  assert.match(terms, /invitation-only/);
  assert.match(terms, /href="privacy\.html"/);

  const login = fs.readFileSync(path.join(root, "login.html"), "utf8");
  assert.match(login, /id="login-required-notice" role="status" aria-live="polite" hidden/);
  assert.match(login, /href="forgot-password\.html"/);
  assert.match(login, /class="auth-card auth-invitation-card"/);
  assert.match(login, /Invitation-only/);
  assert.match(login, /Already applied\? Check your request/);
  for (const [page, form] of [
    ["forgot-password.html", "forgot-password-form"],
    ["reset-password.html", "reset-password-form"],
    ["complete-profile.html", "complete-invitation-form"]
  ]) {
    assert.match(fs.readFileSync(path.join(root, page), "utf8"), new RegExp(`id="${form}"`));
  }

  assert.match(app, /function handleForgotPasswordSubmit\(event\)/);
  assert.match(app, /requireMemberSignIn\(page\.replace\("\.html", ""\), getCurrentRoutePath\(\), "replace"\)/);
  assert.match(app, /navigateTo\(getPostLoginDestination\(\)\)/);
  assert.match(app, /function showLoginRequirementNotice\(\)/);
  assert.match(app, /function handleResetPasswordSubmit\(event\)/);
  assert.match(app, /function handleInvitationCompleteSubmit\(event\)/);
  assert.match(app, /function handleSettingsPasswordSubmit\(event\)/);
  assert.match(app, /If an account exists for that email, a secure reset link is on its way/);
  assert.match(app, /Open the latest Skillex invitation link first/);

  assert.match(backend, /async function sendPasswordReset\(email, redirectTo\)/);
  assert.match(backend, /async function updatePassword\(password\)/);

  const navigation = fs.readFileSync(path.join(root, "js", "navigation.js"), "utf8");
  assert.match(navigation, /history\.pushState\(\{ skillexRoute: routePath \}, "", window\.location\.origin\)/);
  assert.match(navigation, /document\.addEventListener\("click"/);
  assert.match(navigation, /const appPages = new Set/);
  assert.doesNotMatch(navigation, /"admin\.html"/);
  assert.match(navigation, /return new URL\(`\/\$\{filename\}\.html\$\{url\.search\}\$\{url\.hash\}`, url\.origin\)/);
  assert.match(navigation, /parentPages\[currentPage\] \|\| \(appPages\.has\(currentPage\) \? currentPage : "index\.html"\)/);
  assert.match(navigation, /resolveRoute\(new URL\(anchor\.href, window\.location\.href\)\)/);
  assert.match(navigation, /const quickNavigation = document\.querySelector\("\.quick-nav"\)/);
  assert.match(navigation, /if \(navbar && quickNav\.parentElement !== navbar\) navbar\.append\(quickNav\)/);
  assert.match(navigation, /document\.body\.insertBefore\(quickNavigation, siteHeader\.nextSibling\)/);
  assert.match(navigation, /href="settings\.html" data-auth="settings" hidden/);
  assert.match(navigation, /quick-nav__menu-group" aria-labelledby="quick-nav-menu-learning"/);
  assert.match(navigation, /quick-nav__menu-group" aria-labelledby="quick-nav-menu-connect"/);
  assert.match(navigation, /quick-nav__menu-group" aria-labelledby="quick-nav-menu-info"/);
  assert.match(navigation, /visibleNavigationDestinations/);
  assert.match(navigation, /menuTools\.append\(themeToggle\)/);
  assert.match(navigation, /quick-nav__menu-group" aria-labelledby="quick-nav-menu-account"[\s\S]*?href="signup\.html" data-auth="request-access"/);
  assert.doesNotMatch(navigation, /template-topline/);
  assert.doesNotMatch(navigation, /header-settings/);
  assert.doesNotMatch(app, /navActions\.prepend\(requestLink\)/);
  assert.doesNotMatch(app, /const dashboardLink = document\.createElement\("a"\)/);
  assert.match(app, /profileLink\.href = "profile\.html"/);
  assert.match(app, /link\.style\.display = isLoggedIn \? "none" : ""/);
  assert.match(app, /link\.style\.display = isLoggedIn \? "" : "none"/);
  assert.match(app, /isQuickNavLink \? desktopLabel \|\| "My learning" : "Dashboard"/);
  assert.match(app, /const isQuickNavLink = Boolean\(link\.closest\("\.quick-nav__links"\)\)/);
  assert.match(app, /if \(isQuickNavLink\) link\.hidden = !isLoggedIn/);
  const styles = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");
  assert.match(styles, /@media \(min-width: 1024px\) \{\s*\.site-header \.navbar\s*\{\s*display:\s*grid/);
  assert.match(styles, /@media \(min-width: 900px\) and \(max-width: 1023px\) \{\s*\.site-header \.navbar\s*\{\s*display:\s*grid/);
  assert.match(styles, /@media \(min-width: 768px\) and \(max-width: 899\.99px\) \{\s*\.template-topline[\s\S]*?\.site-header \.navbar\s*\{\s*display:\s*grid;\s*grid-template-columns:\s*auto minmax\(0, 1fr\) auto;/);
  assert.match(styles, /@media \(max-width: 767px\) \{\s*\.site-header \.navbar\s*\{\s*display:\s*grid/);
  assert.match(styles, /\.site-header \.quick-nav\s*\{\s*position:\s*static;/);
  assert.match(navigation, /matchMedia\("\(min-width: 768px\)"\)/);
  assert.doesNotMatch(styles, /body:has\(\.quick-nav\) > main\s*\{\s*transition:\s*opacity/);
  assert.doesNotMatch(styles, /data-page-navigating/);
  assert.doesNotMatch(styles, /body\.page-entering > \.quick-nav/);
  assert.match(styles, /\.quick-nav__links\s*\{\s*position:\s*static;\s*display:\s*flex;\s*width:\s*max-content;[^}]*border-radius:\s*999px;/);
  assert.match(styles, /\.quick-nav__menu\s*\{\s*display:\s*none;\s*\}/);
  assert.match(styles, /\.quick-nav\.is-expanded \.quick-nav__menu\s*\{\s*display:\s*grid;\s*\}/);
  assert.match(styles, /\.quick-nav__link\.active\s*\{[^}]*animation:\s*nav-selected-breathe/);
  assert.match(styles, /@keyframes nav-selected-breathe/);
  assert.match(styles, /\.site-header \.quick-nav,\s*\.site-header \.quick-nav > \.container,\s*\.site-header \.quick-nav__links:not\(\.quick-nav__menu\)\s*\{\s*border:\s*0;\s*border-radius:\s*0;\s*background:\s*transparent;/);
  assert.match(styles, /\.quick-nav__more\s*\{\s*position:\s*static;\s*display:\s*inline-grid;/);
  assert.match(styles, /\.site-header \.quick-nav\.is-expanded \.quick-nav__menu:not\(\[hidden\]\)\s*\{\s*display:\s*grid !important;\s*\}/);
  assert.match(styles, /\.site-header \.quick-nav__links:not\(\.quick-nav__menu\) \.quick-nav__link\[data-mobile-primary\]\s*\{\s*min-width:\s*44px;\s*min-height:\s*44px;\s*\}/);
  assert.match(styles, /\.quick-nav > \.container\s*\{[^}]*background:\s*transparent;/);
  assert.match(styles, /html\.dark \.quick-nav\s*,\s*body\.dark \.quick-nav\s*\{\s*border: 0;\s*background: transparent;\s*box-shadow: none;/);
  assert.match(styles, /html\.dark \.quick-nav__links/);
  assert.match(navigation, /linksViewport\.classList\.remove\("has-active-indicator"\)/);
  assert.match(navigation, /style\.setProperty\("--active-width", "0px"\)/);
  assert.match(app, /link\.getAttribute\("aria-current"\) === "page"/);
  assert.ok(styles.includes(".site-header .quick-nav__links:not(.quick-nav__menu) .quick-nav__link.active:hover"));
  assert.ok(styles.includes('quick-nav__more.has-current-page:not([aria-expanded="true"])'));
  assert.ok(styles.includes("animation: nav-selected-breathe 2.6s ease-in-out infinite;"));
  assert.ok(styles.includes("color-mix(in srgb, var(--surface-2) 92%, transparent);"));
  assert.ok(styles.includes("@media (prefers-reduced-motion: reduce)"));
  assert.ok(styles.includes("html.reduce-motion .site-header .quick-nav__links:not(.quick-nav__menu) .quick-nav__link.active"));
  assert.match(styles, /\.quick-nav__links:not\(\.quick-nav__menu\)::before,[\s\S]*?display:\s*none !important;/);
  assert.match(styles, /\.site-header \.quick-nav__links:not\(\.quick-nav__menu\) \.quick-nav__link\.active[\s\S]*?background:\s*transparent !important;/);
  assert.match(styles, /left 700ms cubic-bezier\(\.16, 1, \.3, 1\)/);
  assert.match(styles, /@keyframes brand-mark-trace\s*\{\s*0%, 100% \{\s*stroke-dashoffset: 1/);
  assert.match(styles, /width:\s*clamp\(16px, 4\.8vw, 20px\);/);
  assert.match(styles, /@keyframes brand-mark-trace-reduced\s*\{[^}]*stroke-dashoffset:\s*1/);
  assert.match(styles, /animation:\s*brand-mark-trace-reduced 4\.8s ease-in-out infinite !important;/);
  assert.match(styles, /:root\[data-theme="dark"\] \.site-header \.quick-nav__links:not\(\.quick-nav__menu\) \.quick-nav__link\.active:hover[\s\S]*?background:\s*transparent !important;/);
  const homePage = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(homePage, /id="home-skill-search"[^>]*placeholder="Search skills\.\.\."/);
  assert.match(styles, /@media \(min-width: 768px\) and \(max-width: 899\.99px\)\s*\{\s*\.site-header \.quick-nav__links:not\(\.quick-nav__menu\) \.quick-nav__link\[data-mobile-primary\]\s*\{\s*width:\s*44px;\s*min-width:\s*44px;\s*min-height:\s*44px;/);
  assert.match(styles, /@media \(max-width: 767\.99px\)\s*\{\s*\.page-back-link,[\s\S]*?\.hero-preview__action\s*\{\s*min-height:\s*44px;/);
  assert.match(styles, /\.site-header \.logo__wordmark\s*\{\s*position:\s*absolute;\s*width:\s*1px;\s*height:\s*1px;[^}]*clip:\s*rect/);
  assert.match(styles, /html\.dark \.policy-card,\s*body\.dark \.policy-card\s*\{\s*border-color: var\(--border\);\s*background: var\(--surface\);\s*color: var\(--text\);/);

  const themeInit = fs.readFileSync(path.join(root, "js", "theme-init.js"), "utf8");
  assert.match(themeInit, /document\.documentElement\.classList\.toggle\("dark", useDarkTheme\)/);
  const browse = fs.readFileSync(path.join(root, "browse.html"), "utf8");
  assert.match(browse, /class="skill-search-field"/);
  assert.match(browse, /class="skill-search" aria-label="Search skills" placeholder="Search skills, topics, or categories/);
  assert.match(browse, /reason=member-access&amp;feature=peer-matches&amp;returnTo=browse\.html/);
});

test("public page footers contain only branding and link the HYDEV logo to its owner", () => {
  const root = path.join(__dirname, "..");
  const pages = fs.readdirSync(root).filter((file) => file.endsWith(".html") && file !== "hydev.html");

  for (const page of pages) {
    const html = fs.readFileSync(path.join(root, page), "utf8");
    const footer = html.match(/<footer class="site-footer">([\s\S]*?)<\/footer>/)?.[1];
    assert.ok(footer, `${page} should have a site footer`);
    assert.match(footer, /<p class="footer-copyright">&copy; 2026 Skillex\. All rights reserved\.<\/p>/, page);
    assert.match(footer, /<a class="footer-hydev" href="https:\/\/aliyujazuli\.netlify\.app\/" aria-label="Visit Aliyu Muhammad Jazuli's website">[\s\S]*?<img src="assets\/hydev-logo-tile\.png" alt="" width="116" height="90"/, page);
    assert.match(footer, /footer-attribution[\s\S]*?footer-hydev[\s\S]*?footer-copyright/, page);
    assert.equal([...footer.matchAll(/<a\b/g)].length, 1, `${page} footer should only link the logo`);
  }
});

test("public header logos are static and not home links", () => {
  const root = path.join(__dirname, "..");
  const pages = fs.readdirSync(root).filter((file) => file.endsWith(".html") && file !== "hydev.html");

  for (const page of pages) {
    const html = fs.readFileSync(path.join(root, page), "utf8");
    assert.match(html, /<span class="logo">Skillex<\/span>/, page);
    assert.doesNotMatch(html, /<a\b[^>]*class="logo"/, page);
  }
});

test("password visibility controls are accessible and toggle input visibility", () => {
  const root = path.join(__dirname, "..");
  const app = fs.readFileSync(path.join(root, "js", "script.js"), "utf8");
  const helper = app.match(/function attachPasswordVisibility\(\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(helper, "the app should initialize password visibility controls");

  for (const page of ["login.html", "complete-profile.html", "reset-password.html", "settings.html", "hydev.html"]) {
    const html = fs.readFileSync(path.join(root, page), "utf8");
    const passwordInputs = [...html.matchAll(/<input\b[^>]*type="password"[^>]*>/g)];
    const visibilityControls = [...html.matchAll(/<button\b[^>]*data-password-visibility[^>]*>/g)];
    assert.equal(visibilityControls.length, passwordInputs.length, `${page} should have one visibility control per password`);
    for (const [input] of passwordInputs) {
      const id = input.match(/\bid="([^"]+)"/)?.[1];
      assert.ok(id, `${page} password inputs should have IDs`);
      assert.match(html, new RegExp(`<button\\b[^>]*data-password-visibility[^>]*aria-controls="${id}"`), page);
    }
  }
  const admin = fs.readFileSync(path.join(root, "js", "admin.js"), "utf8");
  assert.match(admin, /querySelectorAll\("\[data-password-visibility\]"\)/);

  const attributes = new Map([
    ["aria-controls", "test-password"],
    ["aria-pressed", "false"]
  ]);
  const listeners = new Map();
  const toggle = {
    dataset: {},
    textContent: "Show",
    getAttribute: (name) => attributes.get(name) || null,
    setAttribute: (name, value) => attributes.set(name, value),
    addEventListener: (name, listener) => listeners.set(name, listener)
  };
  const input = { type: "password" };
  const context = {
    document: {
      querySelectorAll: () => [toggle],
      getElementById: (id) => id === "test-password" ? input : null
    }
  };
  vm.runInNewContext(`${helper}; attachPasswordVisibility();`, context);
  listeners.get("click")();
  assert.equal(input.type, "text");
  assert.equal(toggle.textContent, "Hide");
  assert.equal(attributes.get("aria-pressed"), "true");
  listeners.get("click")();
  assert.equal(input.type, "password");
  assert.equal(toggle.textContent, "Show");
  assert.equal(attributes.get("aria-pressed"), "false");
});

test("invalid login credentials mark both fields and clear their invalid state", () => {
  const app = fs.readFileSync(path.join(__dirname, "..", "js", "script.js"), "utf8");
  const helper = app.match(/function setLoginCredentialInvalidState\(form, invalid\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(helper, "the app should centralize credential error state");

  const fields = ["email", "password"].map(() => {
    const attributes = new Map();
    return {
      attributes,
      setAttribute: (name, value) => attributes.set(name, value),
      removeAttribute: (name) => attributes.delete(name)
    };
  });
  const classes = new Set();
  const form = {
    querySelectorAll: () => fields,
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name)
    },
    offsetWidth: 1
  };
  const context = {};
  vm.runInNewContext(`${helper}; this.setLoginCredentialInvalidState = setLoginCredentialInvalidState;`, context);
  context.setLoginCredentialInvalidState(form, true);
  assert.ok(fields.every((field) => field.attributes.get("aria-invalid") === "true"));
  assert.ok(classes.has("is-invalid"));

  context.setLoginCredentialInvalidState(form, false);
  assert.ok(fields.every((field) => !field.attributes.has("aria-invalid")));
  assert.ok(!classes.has("is-invalid"));
  assert.match(app, /invalid login credentials\|invalid email or password/i);
  assert.match(app, /setLoginCredentialInvalidState\(form, true\)/);
  assert.match(app, /if \(!form\.checkValidity\(\)\) \{[\s\S]*?emailInput\.validity\.typeMismatch/);
});

test("homepage visual hierarchy uses neutral course cards and readable actions", () => {
  const root = path.join(__dirname, "..");
  const home = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const styles = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");
  const app = fs.readFileSync(path.join(root, "js", "script.js"), "utf8");

  assert.match(home, /<main class="home-page">/);
  assert.match(home, /Trade skills, not cash\. <em>Learn from real people\.<\/em>/);
  assert.match(home, /peer-to-peer learning community where teaching what you know unlocks live 1-on-1 sessions and structured skill tracks/);
  assert.match(home, /class="hero-cta-primary" href="signup\.html" data-auth="guest-only">Request an invite/);
  assert.doesNotMatch(home, /class="hero-cta-secondary"/);
  assert.match(home, /Start with one skill you can teach and one you want to learn/);
  assert.match(home, /id="how-it-works"/);
  assert.match(home, /Trade what you know in three steps/);
  assert.match(home, /Learn solo, or swap live/);
  assert.match(home, /Ready to trade what you know\?[\s\S]*?Request early access to start swapping skills and exploring structured tracks/);
  assert.doesNotMatch(home, /1,200\+|80\+ practical skills/);
  assert.doesNotMatch(home, /SKILLEX\s*\/\s*02|A quieter way to grow/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, "login.html"), "utf8"), /SKILLEX\s*\/\s*02/);
  assert.match(styles, /\.home-page \.hero-copy h1,[\s\S]*?font-family:\s*"Newsreader", Georgia, serif;/);
  assert.match(styles, /\.home-page \.hero-card--exchange\s*\{[^}]*border:\s*1px solid #DCE5DF;[^}]*box-shadow:\s*0 10px 30px rgba\(27, 77, 62, 0\.05\);/);
  assert.match(styles, /\.home-page \.home-skill-grid\s*\{[^}]*grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\);/);
  assert.match(styles, /\.home-page \.home-skill-grid\s*\{[^}]*width:\s*min\(100%, 880px\);/);
  assert.match(styles, /\.home-page \.home-skill-grid > \.skill-card:not\(\.skill-card--featured\)\s*\{[^}]*grid-column:\s*auto;/);
  assert.match(home, /class="home-skill-more"[\s\S]*?href="skill\.html\?skill=html-css">HTML &amp; CSS/);
  assert.match(app, /const renderHomeSkillCards = \(\) => homeTracks\s*\.filter\(\(track\) => track\.course\.id !== "html-css"\)/);
  assert.match(styles, /@media \(max-width: 700px\)\s*\{[\s\S]*?\.home-page \.home-skill-grid\s*\{[^}]*max-width:\s*420px;[^}]*grid-template-columns:\s*minmax\(0, 1fr\);/);
  assert.match(styles, /@media \(min-width: 700\.01px\) and \(max-width: 900px\)\s*\{[\s\S]*?\.home-page \.home-skill-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(styles, /\.home-page \.home-access-request-form__consent\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*row;[^}]*align-items:\s*flex-start;/);
  assert.match(styles, /\.home-page \.home-access-request-form__consent input\s*\{[^}]*width:\s*16px;[^}]*height:\s*16px;/);
  assert.match(styles, /\.home-page \.hero-copy \.hero-actions\s*\{[^}]*justify-content:\s*flex-start !important;/);
  assert.match(styles, /@media \(max-width: 700px\)\s*\{[\s\S]*?\.home-page \.home-skill-grid \.skill-card--featured,\s*\.home-page \.home-skill-grid \.skill-card--featured:hover\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) !important;/);
  assert.match(styles, /@media \(max-width: 900px\)\s*\{[\s\S]*?\.site-header \.quick-nav\.is-expanded \.quick-nav__menu:not\(\[hidden\]\)\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) !important;/);
  assert.match(styles, /\.home-page \.home-skill-grid \.skill-card--featured,[\s\S]*?grid-column:\s*span 2;[\s\S]*?grid-template-columns:\s*minmax\(0, 1\.2fr\) minmax\(190px, \.8fr\);/);
  assert.match(styles, /\.home-page \.hero-preview__swap-arrow\s*\{[^}]*width:\s*28px;[^}]*height:\s*28px;[^}]*border-radius:\s*50%;/);
  assert.match(app, /card\.classList\.toggle\("has-member-board", Boolean\(user\?\.id\)\)/);
  assert.match(app, /hero-preview__exchange-gate hero-preview__exchange-gate--member/);
  assert.match(app, /class="hero-popular__chip" type="button" data-home-search-skill=/);
  assert.match(app, /preferredPopularIds = \["ai-automation", "ai-prompt-engineering", "communication-skills"\]/);
  assert.match(app, /homeTrackDefinitions = \[[\s\S]*?communication-skills[\s\S]*?entrepreneurship[\s\S]*?graphic-design[\s\S]*?html-css/);
  assert.match(app, /home-access-request-form[\s\S]*handleAccessRequestSubmit/);
  assert.match(app, /search\.value = skill\.title;[\s\S]*?search\.focus/);
  const guestHero = app.match(/if \(!user\?\.id\) \{\s*const featuredId = window\.__SKILLEX_FEATURED_SKILL_ID;[\s\S]*?\n    return;\n  \}/)?.[0];
  assert.ok(guestHero, "guest homepage should render its featured course and skill-swap preview");
  assert.match(guestHero, /hero-preview__metadata/);
  assert.match(guestHero, /Peer offers[\s\S]*UI Design[\s\S]*You offer[\s\S]*AI Automation/);
  assert.doesNotMatch(guestHero, /Amina|>AM</);
  assert.match(guestHero, /href="signup\.html">Request swap/);
  assert.doesNotMatch(guestHero, /href="login\.html"/);
  assert.match(app, /\|\| "Explore track"/);
  assert.match(styles, /\.home-page \.hero-card--exchange\.has-member-board \.hero-preview__exchange-gate--member\s*\{[^}]*position:\s*static;[^}]*margin-top:\s*16px;/);
  assert.match(styles, /\.home-page \.hero-card--exchange\.has-member-board \.hero-preview__action\s*\{[^}]*background:\s*#0f4936;[^}]*color:\s*#fff;/);
  assert.match(styles, /--home-bg:\s*#F6F8F6;[\s\S]*?--home-surface:\s*#FFFFFF;[\s\S]*?--home-accent:\s*#1B4D3E;/);
  assert.match(styles, /--home-bg:\s*#0C100E;[\s\S]*?--home-surface:\s*#141B18;[\s\S]*?--home-inner:\s*#1C2621;/);
  assert.match(styles, /@media \(min-width: 901px\)\s*\{[\s\S]*?\.home-page \.hero-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1\.05fr\) minmax\(360px, \.95fr\) !important;/);
  assert.match(styles, /@media \(max-width: 900px\)\s*\{[\s\S]*?\.home-page \.hero-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) !important;/);
});

test("page navigation keeps stylesheets active and shows page-specific skeletons", () => {
  const root = path.join(__dirname, "..");
  const navigation = fs.readFileSync(path.join(root, "js", "navigation.js"), "utf8");
  const skeletonSource = fs.readFileSync(path.join(root, "js", "page-skeleton.js"), "utf8");
  const styles = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");
  const app = fs.readFileSync(path.join(root, "js", "script.js"), "utf8");
  const homePage = fs.readFileSync(path.join(root, "index.html"), "utf8");

  assert.match(navigation, /const pageSkeleton = window\.SkillexPageSkeleton/);
  assert.match(navigation, /let renderedRoute = isDirectPage/);
  assert.match(navigation, /if \(target\.href === renderedRoute\) return;/);
  assert.match(navigation, /async function replaceHead\(nextDocument\)/);
  assert.match(navigation, /const existingStylesheets = new Map/);
  assert.match(navigation, /document\.body\.replaceChildren\(\.\.\.bodyNodes, pageSkeleton\.element\)/);
  assert.match(navigation, /renderQuickNavigation\(\);\s*getPageMain\(\)\?\.setAttribute\("aria-busy", "true"\);/);
  assert.match(navigation, /script\.async = false/);
  assert.match(navigation, /return Promise\.allSettled\(pendingScripts\)/);
  assert.doesNotMatch(skeletonSource, /offsetWidth|page-entering/);
  assert.match(navigation, /function getPageMain\(\) \{\s*return \[\.\.\.document\.querySelectorAll\("main"\)\]\s*\.find\(\(main\) => !main\.closest\("\.page-skeleton"\)\) \|\| null;\s*\}/);
  assert.doesNotMatch(navigation, /data-history-back|history\.back\(\)/);
  assert.match(navigation, /"privacy\.html": \["index\.html", "Home"\]/);
  assert.match(navigation, /"terms\.html": \["index\.html", "Home"\]/);
  assert.match(navigation, /"signup\.html": "index\.html"/);
  assert.match(navigation, /href="communities\.html"><svg[\s\S]*?<span>Community<\/span>/);
  assert.match(navigation, /href="swap\.html" data-auth="member-only" aria-label="Exchange"/);
  assert.match(navigation, /window\.getComputedStyle\(link\)\.display !== "none"/);
  assert.match(navigation, /moreButton\.classList\.toggle\("has-current-page", Boolean\(currentPageInMenu\)\)/);
  assert.match(navigation, /const eventPath = event\.composedPath\(\)/);
  assert.match(navigation, /eventPath\.includes\(quickNav\)/);
  assert.match(navigation, /firstMoreLink\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(navigation, /if \(backdrop\) backdrop\.hidden = !expanded;/);
  assert.match(styles, /\.site-header \.quick-nav__menu \.quick-nav__link span\s*\{[^}]*display: inline/);
  assert.match(styles, /position: fixed;\s*top: calc\(env\(safe-area-inset-top\) \+ 68px\);\s*right: 8px;/);
  assert.match(styles, /\.site-header \.nav-actions \.theme-toggle\s*\{\s*width: 44px;\s*min-width: 44px;\s*height: 44px;/);
  assert.match(styles, /\.site-header \.nav-actions \.theme-toggle\s*\{\s*display:\s*none !important;\s*\}/);
  assert.match(styles, /\.quick-nav__menu-items\s*\{\s*display:\s*grid;\s*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(styles, /\.site-header \.nav-actions \.btn,\s*\.site-header \.nav-actions \.btn-sm\s*\{\s*min-height: 44px;\s*min-width: 44px;/);
  assert.match(styles, /\.site-header \.logo\s*\{\s*width: 44px;\s*min-width: 44px;\s*height: 44px;\s*justify-content: center;/);
  assert.match(styles, /\.site-header \.quick-nav__links:not\(\.quick-nav__menu\)\.has-active-indicator::before\s*\{\s*display:\s*block !important;/);
  assert.match(styles, /\.site-header \.quick-nav__more::before\s*\{\s*display:\s*none !important;\s*content:\s*none !important;/);
  assert.match(styles, /\.site-header \.quick-nav__links:not\(\.quick-nav__menu\) \.quick-nav__link\[data-mobile-primary\]\[href="dashboard\.html"\] svg\s*\{\s*display:\s*block;\s*width:\s*21px;/);
  assert.match(styles, /@media \(max-width: 399\.99px\)\s*\{[\s\S]*?grid-template-columns: minmax\(78px, auto\) minmax\(0, 1fr\);[\s\S]*?width: 28px;\s*height: 28px;/);
  assert.match(styles, /@media \(max-width: 767\.99px\)\s*\{[\s\S]*?quick-nav__link\.active[\s\S]*?background: transparent !important;/);
  assert.match(styles, /\.site-header \.quick-nav__links:not\(\.quick-nav__menu\)\.has-active-indicator::before\s*\{[^}]*display:\s*block !important;[^}]*content:\s*"" !important;/);
  assert.match(styles, /\.site-header \.quick-nav__more\s*\{[^}]*min-width: 48px;[\s\S]*?font-size: 10px;/);
  assert.match(styles, /\.site-header \.navbar,\s*\.site-header \.navbar\.container\s*\{\s*display: grid;\s*grid-template-columns: auto minmax\(0, 1fr\);\s*grid-template-areas: "brand navigation";/);
  assert.match(styles, /\.site-header \.nav-actions \[data-auth="login"\]\s*\{[^}]*min-width:\s*56px;/);
  assert.doesNotMatch(homePage, /home-member-access/);
  assert.match(app, /const featuredId = window\.__SKILLEX_FEATURED_SKILL_ID/);
  assert.match(app, /<section class="hero-preview__exchange-gate hero-preview__exchange-gate--guest" aria-label="Sample skill swap">[\s\S]*?Peer offers[\s\S]*?UI Design[\s\S]*?You offer[\s\S]*?AI Automation[\s\S]*?<\/section>/);
  assert.match(styles, /\.home-page \.hero-card--exchange \.hero-preview__exchange-gate--guest\s*\{[^}]*margin-top:\s*26px;[^}]*border:\s*1px solid var\(--home-border\);[^}]*border-radius:\s*12px;/);
  assert.match(styles, /\.site-header\.site-header--guest \.nav-actions\s*\{\s*display:\s*flex;/);
  assert.match(styles, /\.home-page \.hero-card--exchange\s*\{[^}]*transform:\s*none;/);
  assert.match(styles, /\.quick-nav__backdrop\s*\{\s*position:\s*fixed;\s*z-index:\s*999;\s*inset:\s*0;/);
  assert.doesNotMatch(styles, /quick-nav-menu-open/);
  assert.match(styles, /\.site-header \.quick-nav\.is-expanded \.quick-nav__menu\s*\{\s*position:\s*fixed;\s*top:\s*calc\(env\(safe-area-inset-top\) \+ 68px\);\s*right:\s*8px;/);
  assert.match(styles, /@keyframes nav-icon-counter-breathe/);
  assert.match(styles, /backdrop-filter:\s*blur\(36px\) saturate\(155%\)/);
  assert.match(styles, /html\.dark \.learning-panel,\s*body\.dark \.learning-panel\s*\{[^}]*background:\s*transparent;/);
  assert.match(navigation, /document\.addEventListener\("wheel", preventPageScrollOutsideOpenMenu, \{ passive: false \}\)/);
  assert.match(navigation, /document\.addEventListener\("touchmove", preventPageScrollOutsideOpenMenu, \{ passive: false \}\)/);
  assert.match(navigation, /if \(!openMenu \|\| openMenu\.contains\(event\.target\)\) return;/);
  assert.match(navigation, /siteHeader\?\.classList\.toggle\("quick-nav-open", expanded\)/);
  assert.match(app, /if \(link\.closest\("\.quick-nav__links"\)\) link\.hidden = !isLoggedIn;/);
  assert.match(app, /link\.style\.display = isLoggedIn \? "" : "none";/);
  assert.match(navigation, /const timeout = window\.setTimeout\(\(\) => controller\.abort\(\), 20000\)/);
  assert.match(navigation, /You're offline\. Reconnect to open this page\./);
  assert.match(navigation, /window\.addEventListener\("offline"/);
  assert.match(navigation, /if \(sequence === navigationSequence\) \{\s*const quickNav = document\.querySelector\("\.quick-nav"\);\s*if \(quickNav\) positionCurrentActiveIndicator\(quickNav\);\s*getPageMain\(\)\?\.removeAttribute\("aria-busy"\);/);
  assert.match(navigation, /if \(initialized\) window\.scrollTo\(0, 0\);/);
  assert.doesNotMatch(navigation, /pageNavigating|setNavigationLoading/);
  assert.match(navigation, /pageSkeleton\?\.show\(target\.pathname\);[\s\S]*?await replaceHead\(nextDocument\)/);
  assert.match(navigation, /pageSkeleton\?\.hide\(\)/);
  assert.match(navigation, /<svg class="brand-mark" width="38" height="38"/);
  assert.doesNotMatch(styles, /body\[data-page-navigating="true"\]/);
  assert.match(styles, /\.page-skeleton\[data-visible="false"\]/);
  assert.match(styles, /page-skeleton-shimmer/);
  assert.match(styles, /\.page-skeleton__metrics,\s*\.page-skeleton__saved/);
  assert.match(styles, /\.page-skeleton__course-lessons/);
  assert.match(styles, /\.auth-shell--login > \.page-back-link\s*\{\s*grid-column: 1 \/ -1;\s*justify-self: start;\s*\}/);
  assert.match(styles, /body:has\(\.quick-nav\) \.page-shell\s*\{\s*padding-top: 24px;\s*\}/);
  assert.match(styles, /body:has\(\.quick-nav\) \.page-shell\s*\{\s*padding-top: 16px;\s*\}/);
  assert.match(styles, /body:has\(main\.settings-page\) > \.settings-page\s*\{\s*padding-top: 16px;\s*\}/);
  assert.match(styles, /\.theme-option input:checked \+ \.theme-option__card \.theme-option__copy strong,[\s\S]*?\.theme-option__copy small \{\s*color: var\(--theme-selected-ink\);/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/);

  const skeleton = fs.readFileSync(path.join(root, "js", "page-skeleton.js"), "utf8");
  assert.match(skeleton, /skeleton\.dataset\.visible = "false"/);
  assert.doesNotMatch(skeleton, /show\(getCurrentPage\(\)\)/);
  assert.match(skeleton, /const pageContent = \(page\) =>/);
  assert.match(skeleton, /page-skeleton__hero/);
  assert.match(skeleton, /page-skeleton__form/);
  assert.match(skeleton, /page-skeleton__settings/);
  assert.match(skeleton, /page-skeleton__course/);
  assert.match(skeleton, /window\.SkillexPageSkeleton = \{ element: skeleton, show, hide \}/);
  assert.match(app, /window\.SkillexAppReady = initializeApp\(\)/);
  assert.match(app, /window\.SkillexPageSkeleton\?\.hide\(\)/);
  for (const page of fs.readdirSync(root).filter((file) => file.endsWith(".html") && file !== "hydev.html")) {
    const html = fs.readFileSync(path.join(root, page), "utf8");
    assert.match(html, /<script src="js\/page-skeleton\.js"><\/script>/, page);
    assert.match(html, /<script src="js\/app-version\.js"><\/script>/, page);
    assert.match(html, /<script src="js\/app-lifecycle\.js"><\/script>/, page);
    assert.ok(
      html.indexOf("js/app-version.js") < html.indexOf("js/app-lifecycle.js")
        && html.indexOf("js/app-lifecycle.js") < html.indexOf("js/script.js"),
      `${page} should load the app version and lifecycle before the main script`
    );
    assert.match(html, /body\[data-page-loading="true"\] > :not\(\.page-skeleton\)/, page);
    if (/<meta name="robots" content="index, follow/.test(html)) {
      assert.match(html, /property="og:image" content="https:\/\/skillex-hydev\.netlify\.app\/assets\/skillex-social\.png"/, page);
      assert.match(html, /property="og:image:width" content="1200"/, page);
      assert.match(html, /property="og:image:height" content="630"/, page);
      assert.match(html, /name="twitter:card" content="summary_large_image"/, page);
    } else if (html.includes("og:image")) {
      assert.match(html, /assets\/skillex-icon-512\.png/, page);
      assert.match(html, /name="twitter:card" content="summary"/, page);
    }
    const adminPage = fs.readFileSync(path.join(root, "hydev.html"), "utf8");
    assert.match(adminPage, /name="robots" content="noindex, nofollow"/);
    assert.doesNotMatch(adminPage, /js\/navigation\.js|js\/script\.js/);
  }

  for (const page of ["privacy.html", "terms.html"]) {
    const html = fs.readFileSync(path.join(root, page), "utf8");
    assert.doesNotMatch(html, /class="policy-back"|signup\.html#new-request/);
  }
});

test("dashboard appears once in primary navigation and settings stays in the menu", () => {
  const root = path.join(__dirname, "..");
  const navigation = fs.readFileSync(path.join(root, "js", "navigation.js"), "utf8");
  const primaryNavigation = navigation.match(/<nav class="quick-nav__links" aria-label="Primary navigation">([\s\S]*?)<\/nav>/)?.[1];
  assert.ok(primaryNavigation, "the primary navigation should be present");
  assert.equal([...primaryNavigation.matchAll(/href="dashboard\.html"/g)].length, 1);
  assert.doesNotMatch(primaryNavigation, /href="settings\.html"/);
  assert.match(navigation, /quick-nav__menu-group" aria-labelledby="quick-nav-menu-account"[\s\S]*?href="settings\.html" data-auth="settings" hidden/);

  const pages = fs.readdirSync(root).filter((file) => file.endsWith(".html") && file !== "hydev.html");
  for (const page of pages) {
    const html = fs.readFileSync(path.join(root, page), "utf8");
    const navActions = html.match(/<div class="nav-actions">([\s\S]*?)<\/div>/)?.[1] || "";
    assert.doesNotMatch(navActions, /href="dashboard\.html"/, `${page} should not duplicate Dashboard in the header actions`);
  }
});

test("invitation callbacks show verified account setup and use the invited request metadata", () => {
  const root = path.join(__dirname, "..");
  const navigation = fs.readFileSync(path.join(root, "js", "navigation.js"), "utf8");
  const app = fs.readFileSync(path.join(root, "js", "script.js"), "utf8");
  const signupPage = fs.readFileSync(path.join(root, "signup.html"), "utf8");
  const invitePage = fs.readFileSync(path.join(root, "complete-profile.html"), "utf8");
  const authForms = app.match(/function attachAuthForms\(\) \{[\s\S]*?\n\}/)?.[0];
  const inviteSetup = authForms?.match(/if \(completeInvitationForm\) \{[\s\S]*?\n  \}/)?.[0];
  const invitationRouteHelper = app.match(/function getInvitationSetupRoute\(session, callbackUrl, currentPage\) \{[\s\S]*?\n\}/)?.[0];

  assert.match(navigation, /authType === "invite"\s*\?\s*`\/complete-profile\.html/);
  assert.match(app, /if \(pageAtStart === "complete-profile\.html"\) showInvitationAccountStatus\(session\)/);
  assert.match(app, /session\.user\.user_metadata\?\.access_request_id/);
  assert.match(app, /getInvitationSetupRoute\(session, window\.location\.href, pageAtStart\)/);
  assert.match(app, /Invitation verified for \$\{email\}/);
  assert.match(signupPage, /If approved, you’ll receive an email with steps to set up your account/);
  assert.match(app, /Accept it, then create your password and complete your profile/);
  assert.match(invitePage, /id="complete-invitation-account"[^>]*hidden/);
  assert.match(invitePage, /id="complete-invitation-form"/);
  assert.match(invitePage, /name="name"[^>]*required/);
  assert.ok(inviteSetup);
  assert.doesNotMatch(inviteSetup, /submit\.disabled\s*=\s*true/);

  assert.ok(invitationRouteHelper);
  const context = { URL, URLSearchParams };
  vm.runInNewContext(
    `${invitationRouteHelper}; this.getInvitationSetupRoute = getInvitationSetupRoute;`,
    context
  );
  const session = { user: { user_metadata: { access_request_id: "11111111-1111-4111-8111-111111111111" } } };
  assert.equal(
    context.getInvitationSetupRoute(session, "https://skillex.example/?code=invite-code", "index.html"),
    "complete-profile.html?requestId=11111111-1111-4111-8111-111111111111"
  );
  assert.equal(
    context.getInvitationSetupRoute(session, "https://skillex.example/#access_token=invite-token&type=invite", "index.html"),
    "complete-profile.html?requestId=11111111-1111-4111-8111-111111111111"
  );
  assert.equal(
    context.getInvitationSetupRoute(session, "https://skillex.example/?type=recovery&code=reset-code", "index.html"),
    ""
  );
  assert.equal(
    context.getInvitationSetupRoute(session, "https://skillex.example/?code=invite-code", "complete-profile.html"),
    ""
  );
  assert.match(app, /Keep passwords and personal details private/);
  assert.doesNotMatch(app, /Keep passwords and payment details private/);
});

test("backend and connectivity errors are translated into clear user-facing guidance", () => {
  const app = fs.readFileSync(path.join(__dirname, "..", "js", "script.js"), "utf8");
  const helper = app.match(/function getUserFacingError\(error, fallback\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(helper, "the app should centralize user-facing error messages");
  const networkHelper = app.match(/function isNetworkFailure\(error\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(networkHelper, "the app should recognize network failures");
  const context = { navigator: { onLine: true }, TypeError };
  vm.runInNewContext(`${networkHelper}; ${helper}; this.getUserFacingError = getUserFacingError;`, context);

  const schemaError = Object.assign(new Error("column profile_skills.custom_skill does not exist"), { code: "42703" });
  const message = context.getUserFacingError(schemaError, "Try again.");
  assert.equal(message, "This feature is temporarily unavailable while Skillex updates its data setup. Please try again later.");
  assert.doesNotMatch(message, /profile_skills|custom_skill|42703/);

  const safetyError = new Error("Messaging is temporarily unavailable because safety controls are not fully set up. Please try again later.");
  assert.equal(context.getUserFacingError(safetyError, "Try again."), safetyError.message);

  context.navigator.onLine = false;
  assert.equal(
    context.getUserFacingError(new Error("Failed to fetch"), "Try again."),
    "You're offline. Reconnect and try again."
  );
});
