const assert = require("node:assert/strict");
const test = require("node:test");

const adminFunction = require("../netlify/functions/admin.js");
const accessRequestFunction = require("../netlify/functions/access-requests.js");
const contactFunction = require("../netlify/functions/contact.js");
const publicContentFunction = require("../netlify/functions/public-content.js");
const deleteAccountFunction = require("../netlify/functions/delete-account.js");
const reportMessageFunction = require("../netlify/functions/report-message.js");

const ownerId = "11111111-1111-4111-8111-111111111111";
const requestId = "22222222-2222-4222-8222-222222222222";

test("account deletion authenticates the member and removes linked data", async () => {
  await withEnvironment({
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test",
    SUPABASE_PUBLISHABLE_KEY: "publishable-test"
  }, async () => {
    const previousFetch = global.fetch;
    const calls = [];
    global.fetch = async (url, options = {}) => {
      const requestUrl = new URL(String(url));
      calls.push({ requestUrl, options });
      if (requestUrl.pathname.endsWith("/auth/v1/user")) {
        return jsonResponse(200, { id: ownerId, email: "member@example.com" });
      }
      if (requestUrl.pathname === "/rest/v1/profiles") {
        return { ok: true, status: 200, text: async () => JSON.stringify([{ avatar_path: `${ownerId}/avatar.webp` }]) };
      }
      return { ok: true, status: 200, text: async () => "" };
    };
    try {
      const anonymous = await deleteAccountFunction.handler({ httpMethod: "POST", headers: {} });
      assert.equal(anonymous.statusCode, 401);
      assert.equal(calls.length, 0);

      const deleted = await deleteAccountFunction.handler({
        httpMethod: "POST",
        headers: { authorization: "Bearer member-token" }
      });
      assert.equal(deleted.statusCode, 200);
      assert.deepEqual(JSON.parse(deleted.body), { deleted: true, warnings: [] });
      assert.deepEqual(calls.map(({ requestUrl }) => requestUrl.pathname), [
        "/auth/v1/user",
        "/rest/v1/profiles",
        `/auth/v1/admin/users/${ownerId}`,
        "/storage/v1/object/avatars",
        "/rest/v1/access_requests"
      ]);
      assert.equal(calls[2].options.method, "DELETE");
      assert.equal(calls[3].options.method, "DELETE");
      assert.deepEqual(JSON.parse(calls[3].options.body), { prefixes: [`${ownerId}/avatar.webp`] });
      assert.equal(calls[4].options.method, "DELETE");
      assert.equal(calls[4].requestUrl.searchParams.get("email"), "eq.member@example.com");
      assert.ok(calls.slice(1).every(({ options }) => options.headers.apikey === "service-role-test"));
    } finally {
      global.fetch = previousFetch;
    }
  });
});

function jsonResponse(status, value) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => value,
    text: async () => JSON.stringify(value)
  };
}

async function withEnvironment(values, callback) {
  const previous = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  for (const [key, value] of Object.entries(values)) process.env[key] = value;
  try {
    return await callback();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("owner dashboard rejects anonymous and non-owner users before reading private data", async () => {
  await withEnvironment({
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test",
    SUPABASE_PUBLISHABLE_KEY: "publishable-test",
    ADMIN_EMAIL: "owner@example.com",
    PUBLIC_SITE_URL: "https://skillex.example"
  }, async () => {
    const previousFetch = global.fetch;
    const calls = [];
    global.fetch = async (url, options) => {
      calls.push({ url: String(url), options });
      return jsonResponse(200, {
        id: "33333333-3333-4333-8333-333333333333",
        email: "member@example.com",
        email_confirmed_at: "2026-01-01T00:00:00Z"
      });
    };
    try {
      const anonymous = await adminFunction.handler({ httpMethod: "GET", headers: {} });
      assert.equal(anonymous.statusCode, 401);
      assert.equal(calls.length, 0);

      const member = await adminFunction.handler({
        httpMethod: "GET",
        headers: { authorization: "Bearer member-token" }
      });
      assert.equal(member.statusCode, 403);
      assert.equal(calls.length, 1);
      assert.match(calls[0].url, /\/auth\/v1\/user$/);
    } finally {
      global.fetch = previousFetch;
    }
  });
});

test("owner dashboard identifies missing Netlify configuration", async () => {
  await withEnvironment({
    SUPABASE_URL: "",
    SUPABASE_SERVICE_ROLE_KEY: "",
    SUPABASE_PUBLISHABLE_KEY: "",
    ADMIN_EMAIL: "",
    PUBLIC_SITE_URL: ""
  }, async () => {
    const result = await adminFunction.handler({ httpMethod: "GET", headers: {} });
    assert.equal(result.statusCode, 503);
    assert.match(JSON.parse(result.body).error, /not configured/i);
    assert.match(JSON.parse(result.body).error, /service-role key/i);
  });
});

test("owner member list includes invited Auth users without profiles", async () => {
  await withEnvironment({
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test",
    SUPABASE_PUBLISHABLE_KEY: "publishable-test",
    ADMIN_EMAIL: "owner@example.com",
    PUBLIC_SITE_URL: "https://skillex.example"
  }, async () => {
    const previousFetch = global.fetch;
    const calls = [];
    const invitedId = "33333333-3333-4333-8333-333333333333";
    const activeId = "44444444-4444-4444-8444-444444444444";
    global.fetch = async (url, options = {}) => {
      const requestUrl = new URL(String(url));
      calls.push({ requestUrl, options });
      if (requestUrl.pathname.endsWith("/auth/v1/user")) {
        return jsonResponse(200, {
          id: ownerId,
          email: "owner@example.com",
          email_confirmed_at: "2026-01-01T00:00:00Z"
        });
      }
      if (requestUrl.pathname.endsWith("/auth/v1/admin/users")) {
        return jsonResponse(200, {
          users: [
            { id: invitedId, email: "invitee@example.com", created_at: "2026-12-26T09:00:00Z", last_sign_in_at: null, user_metadata: {} },
            { id: activeId, email: "member@example.com", email_confirmed_at: "2026-12-26T09:01:00Z", last_sign_in_at: "2026-12-26T10:00:00Z", user_metadata: { full_name: "Active Member" } }
          ]
        });
      }
      if (requestUrl.pathname === "/rest/v1/profiles") {
        return jsonResponse(200, [{ id: activeId, display_name: "Profile Name", bio: "Hello" }]);
      }
      throw new Error(`Unexpected request: ${requestUrl}`);
    };
    try {
      const result = await adminFunction.handler({
        httpMethod: "GET",
        headers: { authorization: "Bearer owner-token" },
        queryStringParameters: { resource: "members" }
      });
      assert.equal(result.statusCode, 200);
      const { members, hasMore } = JSON.parse(result.body);
      assert.equal(members.length, 2);
      assert.equal(members[0].name, "invitee");
      assert.equal(members[0].emailConfirmed, false);
      assert.equal(members[1].name, "Profile Name");
      assert.equal(members[1].emailConfirmed, true);
      assert.equal(members[1].lastSignInAt, "2026-12-26T10:00:00Z");
      assert.equal(hasMore, false);
      assert.equal(calls.find(({ requestUrl }) => requestUrl.pathname.endsWith("/auth/v1/admin/users"))
        .requestUrl.searchParams.get("per_page"), "100");
    } finally {
      global.fetch = previousFetch;
    }
  });
});

test("owner overview loads exact statistics in one database request", async () => {
  await withEnvironment({
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test",
    SUPABASE_PUBLISHABLE_KEY: "publishable-test",
    ADMIN_EMAIL: "owner@example.com",
    PUBLIC_SITE_URL: "https://skillex.example"
  }, async () => {
    const previousFetch = global.fetch;
    const calls = [];
    const metrics = {
      totalRequests: 11,
      pendingRequests: 3,
      approvedRequests: 2,
      invitedRequests: 1,
      completedRequests: 4,
      declinedRequests: 1,
      members: 8,
      activeMembers: 4,
      pendingMembers: 2,
      suspendedMembers: 1,
      communityPosts: 10,
      publishedPosts: 7,
      hiddenPosts: 2,
      removedPosts: 1,
      sitePages: 15,
      publishedPages: 12,
      announcements: 6,
      draftAnnouncements: 2,
      publishedAnnouncements: 4,
      messageReports: 10,
      newMessageReports: 3,
      inReviewMessageReports: 2,
      resolvedMessageReports: 4,
      dismissedMessageReports: 1,
      exchanges: 17,
      requestedExchanges: 6,
      acceptedExchanges: 5,
      declinedExchanges: 2,
      cancelledExchanges: 1,
      completedExchanges: 3,
      messages: 18,
      learningProgress: 9,
      savedSkills: 12,
      savedLessons: 23,
      catalogSkills: 17
    };
    global.fetch = async (url, options = {}) => {
      const requestUrl = new URL(String(url));
      calls.push({ requestUrl, options });
      if (requestUrl.pathname.endsWith("/auth/v1/user")) {
        return jsonResponse(200, {
          id: ownerId,
          email: "owner@example.com",
          email_confirmed_at: "2026-01-01T00:00:00Z"
        });
      }
      assert.equal(requestUrl.pathname, "/rest/v1/rpc/admin_dashboard_metrics");
      assert.equal(options.method, "POST");
      assert.equal(options.headers.apikey, "service-role-test");
      assert.deepEqual(JSON.parse(options.body), { p_owner_email: "owner@example.com" });
      return jsonResponse(200, metrics);
    };
    try {
      const result = await adminFunction.handler({
        httpMethod: "GET",
        headers: { authorization: "Bearer owner-token" },
        queryStringParameters: { resource: "overview" }
      });
      assert.equal(result.statusCode, 200);
      assert.deepEqual(JSON.parse(result.body).metrics, {
        totalRequests: 11,
        pendingRequests: 3,
        approvedRequests: 2,
        invitedRequests: 1,
        completedRequests: 4,
        declinedRequests: 1,
        members: 8,
        activeMembers: 4,
        pendingMembers: 2,
        suspendedMembers: 1,
        communityPosts: 10,
        publishedPosts: 7,
        hiddenPosts: 2,
        removedPosts: 1,
        sitePages: 15,
        publishedPages: 12,
        announcements: 6,
        draftAnnouncements: 2,
        publishedAnnouncements: 4,
        messageReports: 10,
        newMessageReports: 3,
        inReviewMessageReports: 2,
        resolvedMessageReports: 4,
        dismissedMessageReports: 1,
        exchanges: 17,
        requestedExchanges: 6,
        acceptedExchanges: 5,
        declinedExchanges: 2,
        cancelledExchanges: 1,
        completedExchanges: 3,
        messages: 18,
        learningProgress: 9,
        savedSkills: 12,
        savedLessons: 23,
        catalogSkills: 17
      });
      const databaseCalls = calls.filter(({ requestUrl }) => requestUrl.pathname.includes("/rest/v1/"));
      assert.equal(databaseCalls.length, 1);
    } finally {
      global.fetch = previousFetch;
    }
  });
});

test("owner page list includes publication timestamps for draft status", async () => {
  await withEnvironment({
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test",
    SUPABASE_PUBLISHABLE_KEY: "publishable-test",
    ADMIN_EMAIL: "owner@example.com",
    PUBLIC_SITE_URL: "https://skillex.example"
  }, async () => {
    const previousFetch = global.fetch;
    let pagesUrl;
    global.fetch = async (url) => {
      const requestUrl = new URL(String(url));
      if (requestUrl.pathname.endsWith("/auth/v1/user")) {
        return jsonResponse(200, {
          id: ownerId,
          email: "owner@example.com",
          email_confirmed_at: "2026-01-01T00:00:00Z"
        });
      }
      pagesUrl = requestUrl;
      return jsonResponse(200, [{
        page_key: "about",
        title: "About",
        content: {},
        draft_content: {},
        published_at: "2026-11-13T21:00:00Z",
        updated_at: "2026-11-13T21:00:00Z"
      }]);
    };
    try {
      const result = await adminFunction.handler({
        httpMethod: "GET",
        headers: { authorization: "Bearer owner-token" },
        queryStringParameters: { resource: "pages" }
      });
      assert.equal(result.statusCode, 200);
      assert.equal(pagesUrl.searchParams.get("select"),
        "page_key,title,content,draft_content,published_at,updated_at");
      assert.equal(JSON.parse(result.body).pages[0].published_at, "2026-11-13T21:00:00Z");
    } finally {
      global.fetch = previousFetch;
    }
  });
});

test("owner dashboard lists private message reports and can update their review status", async () => {
  await withEnvironment({
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test",
    SUPABASE_PUBLISHABLE_KEY: "publishable-test",
    ADMIN_EMAIL: "owner@example.com",
    PUBLIC_SITE_URL: "https://skillex.example"
  }, async () => {
    const previousFetch = global.fetch;
    const calls = [];
    const reportId = "33333333-3333-4333-8333-333333333333";
    global.fetch = async (url, options = {}) => {
      const requestUrl = new URL(String(url));
      calls.push({ requestUrl, options });
      if (requestUrl.pathname.endsWith("/auth/v1/user")) {
        return jsonResponse(200, {
          id: ownerId,
          email: "owner@example.com",
          email_confirmed_at: "2026-01-01T00:00:00Z"
        });
      }
      if (requestUrl.pathname === "/rest/v1/swap_message_reports" && options.method === "PATCH") {
        return jsonResponse(200, [{ id: reportId, status: "resolved" }]);
      }
      if (requestUrl.pathname === "/rest/v1/swap_message_reports") {
        return jsonResponse(200, [{
          id: reportId,
          reporter_id: ownerId,
          reported_user_id: requestId,
          swap_request_id: "44444444-4444-4444-8444-444444444444",
          message_id: null,
          reason: "harassment",
          details: "Please review this exchange.",
          reported_message_body: "An example message",
          status: "new",
          created_at: "2026-12-25T12:00:00Z"
        }]);
      }
      if (requestUrl.pathname === "/rest/v1/profiles") {
        return jsonResponse(200, [
          { id: ownerId, display_name: "Reporter" },
          { id: requestId, display_name: "Reported member" }
        ]);
      }
      assert.fail(`unexpected request: ${requestUrl}`);
    };
    try {
      const listed = await adminFunction.handler({
        httpMethod: "GET",
        headers: { authorization: "Bearer owner-token" },
        queryStringParameters: { resource: "message-reports" }
      });
      assert.equal(listed.statusCode, 200);
      const report = JSON.parse(listed.body).reports[0];
      assert.equal(report.reporter_name, "Reporter");
      assert.equal(report.reported_name, "Reported member");
      assert.equal(report.reported_message_body, "An example message");
      assert.equal(calls[1].requestUrl.searchParams.get("select"),
        "id,reporter_id,reported_user_id,swap_request_id,message_id,reason,details,reported_message_body,status,created_at,updated_at");

      const updated = await adminFunction.handler({
        httpMethod: "POST",
        headers: { authorization: "Bearer owner-token" },
        body: JSON.stringify({ action: "update-message-report", reportId, status: "resolved" })
      });
      assert.equal(updated.statusCode, 200);
      assert.equal(JSON.parse(updated.body).status, "resolved");
      assert.equal(calls.at(-1).options.method, "PATCH");
      assert.deepEqual(JSON.parse(calls.at(-1).options.body), { status: "resolved" });
    } finally {
      global.fetch = previousFetch;
    }
  });
});

test("owner approval sends a Supabase invite before advancing the request to invited", async () => {
  await withEnvironment({
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test",
    SUPABASE_PUBLISHABLE_KEY: "publishable-test",
    ADMIN_EMAIL: "owner@example.com",
    PUBLIC_SITE_URL: "https://skillex.example/"
  }, async () => {
    const previousFetch = global.fetch;
    const calls = [];
    global.fetch = async (url, options = {}) => {
      const urlText = String(url);
      calls.push({ url: urlText, options });
      if (urlText.endsWith("/auth/v1/user")) {
        return jsonResponse(200, {
          id: ownerId,
          email: "OWNER@example.com",
          email_confirmed_at: "2026-01-01T00:00:00Z"
        });
      }
      if (urlText.includes("/auth/v1/invite?")) return jsonResponse(200, { id: "invited-user-id" });
      if (urlText.includes("/rest/v1/access_requests") && options.method === "PATCH") {
        return jsonResponse(200, [{ id: requestId, status: "invited", updated_at: "2026-11-13T21:00:00Z" }]);
      }
      if (urlText.includes("/rest/v1/access_requests")) {
        return jsonResponse(200, [{
          id: requestId,
          name: "Test User",
          email: "invitee@example.com",
          status: "approved"
        }]);
      }
      throw new Error(`Unexpected request: ${urlText}`);
    };
    try {
      const result = await adminFunction.handler({
        httpMethod: "POST",
        headers: { authorization: "Bearer owner-token" },
        body: JSON.stringify({ action: "invite-request", requestId })
      });
      assert.equal(result.statusCode, 200);
      assert.equal(JSON.parse(result.body).status, "invited");

      const inviteCall = calls.find(({ url }) => url.includes("/auth/v1/invite?"));
      assert.ok(inviteCall);
      assert.equal(JSON.parse(inviteCall.options.body).email, "invitee@example.com");
      assert.equal(JSON.parse(inviteCall.options.body).data.access_request_id, requestId);
      const inviteUrl = new URL(inviteCall.url);
      const redirectTo = new URL(inviteUrl.searchParams.get("redirect_to"));
      assert.equal(redirectTo.pathname, "/complete-profile.html");
      assert.equal(redirectTo.searchParams.get("requestId"), requestId);
      const statusUpdate = calls.find(({ url, options }) => url.includes("/rest/v1/access_requests") && options.method === "PATCH");
      assert.equal(JSON.parse(statusUpdate.options.body).status, "invited");
    } finally {
      global.fetch = previousFetch;
    }
  });
});

test("private message report validates input and falls back to Gmail", async () => {
  await withEnvironment({
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test",
    SUPABASE_PUBLISHABLE_KEY: "publishable-test",
    GMAIL_CLIENT_ID: "client-id",
    GMAIL_CLIENT_SECRET: "client-secret",
    GMAIL_REFRESH_TOKEN: "refresh-token",
    GMAIL_SENDER_EMAIL: "sender@example.com",
    CONTACT_RECIPIENT_EMAIL: "owner@example.com"
  }, async () => {
    const previousFetch = global.fetch;
    global.fetch = async (url) => {
      if (String(url).includes("oauth2.googleapis.com/token")) {
        return jsonResponse(200, { access_token: "gmail-token" });
      }
      if (String(url).includes("gmail.googleapis.com/gmail/v1/users/me/messages/send")) {
        return jsonResponse(200, { id: "report-email-id" });
      }
      throw new Error(`Unexpected request: ${url}`);
    };
    try {
      const invalid = await reportMessageFunction.handler({
        httpMethod: "POST",
        headers: {},
        body: JSON.stringify({})
      });
      assert.equal(invalid.statusCode, 400);

      const fallback = await reportMessageFunction.handler({
        httpMethod: "POST",
        headers: { authorization: "Bearer member-token" },
        body: JSON.stringify({
          reporterId: ownerId,
          reportedUserId: "22222222-2222-4222-8222-222222222222",
          requestId: requestId,
          reason: "unsafe",
          details: "The message asked for private information."
        })
      });
      assert.equal(fallback.statusCode, 202);
      assert.equal(JSON.parse(fallback.body).delivery, "email");
    } finally {
      global.fetch = previousFetch;
    }
  });
});

test("failed Supabase invitation leaves the approved request unchanged", async () => {
  await withEnvironment({
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test",
    SUPABASE_PUBLISHABLE_KEY: "publishable-test",
    ADMIN_EMAIL: "owner@example.com",
    PUBLIC_SITE_URL: "https://skillex.example"
  }, async () => {
    const previousFetch = global.fetch;
    const calls = [];
    global.fetch = async (url) => {
      const urlText = String(url);
      calls.push(urlText);
      if (urlText.endsWith("/auth/v1/user")) {
        return jsonResponse(200, { id: ownerId, email: "owner@example.com", confirmed_at: "2026-01-01T00:00:00Z" });
      }
      if (urlText.includes("/auth/v1/invite?")) return jsonResponse(422, { message: "invite failed" });
      if (urlText.includes("/rest/v1/access_requests")) {
        return jsonResponse(200, [{ id: requestId, name: "Test User", email: "invitee@example.com", status: "approved" }]);
      }
      throw new Error(`Unexpected request: ${urlText}`);
    };
    try {
      const result = await adminFunction.handler({
        httpMethod: "POST",
        headers: { authorization: "Bearer owner-token" },
        body: JSON.stringify({ action: "invite-request", requestId })
      });
      assert.equal(result.statusCode, 503);
      assert.equal(calls.some((url) => url.includes("/rest/v1/access_requests") && url.includes("PATCH")), false);
    } finally {
      global.fetch = previousFetch;
    }
  });
});

test("page publishing uses the saved draft rather than unsaved browser content", async () => {
  await withEnvironment({
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test",
    SUPABASE_PUBLISHABLE_KEY: "publishable-test",
    ADMIN_EMAIL: "owner@example.com",
    PUBLIC_SITE_URL: "https://skillex.example"
  }, async () => {
    const previousFetch = global.fetch;
    const savedContent = { "hero-title": "Saved page heading" };
    const calls = [];
    global.fetch = async (url, options = {}) => {
      const urlText = String(url);
      calls.push({ url: urlText, options });
      if (urlText.endsWith("/auth/v1/user")) {
        return jsonResponse(200, { id: ownerId, email: "owner@example.com", email_confirmed_at: "2026-01-01T00:00:00Z" });
      }
      if (urlText.includes("/rest/v1/site_pages") && options.method === "PATCH") {
        return jsonResponse(200, [{
          page_key: "about",
          title: "About Skillex",
          content: savedContent,
          draft_content: savedContent
        }]);
      }
      if (urlText.includes("/rest/v1/site_pages")) {
        return jsonResponse(200, [{ page_key: "about", draft_content: savedContent }]);
      }
      throw new Error(`Unexpected request: ${urlText}`);
    };
    try {
      const result = await adminFunction.handler({
        httpMethod: "POST",
        headers: { authorization: "Bearer owner-token" },
        body: JSON.stringify({
          action: "publish-page",
          pageKey: "about",
          content: { "hero-title": "Unsaved browser change" }
        })
      });
      assert.equal(result.statusCode, 200);
      const pagePatch = calls.find(({ url, options }) => url.includes("/rest/v1/site_pages") && options.method === "PATCH");
      assert.deepEqual(JSON.parse(pagePatch.options.body).content, savedContent);
    } finally {
      global.fetch = previousFetch;
    }
  });
});

test("contact messages go only through Gmail API and never enter an admin inbox store", async () => {
  await withEnvironment({
    GMAIL_CLIENT_ID: "client-id",
    GMAIL_CLIENT_SECRET: "client-secret",
    GMAIL_REFRESH_TOKEN: "refresh-token",
    GMAIL_SENDER_EMAIL: "owner@example.com",
    CONTACT_RECIPIENT_EMAIL: "owner@example.com"
  }, async () => {
    const previousFetch = global.fetch;
    const calls = [];
    global.fetch = async (url, options) => {
      calls.push({ url: String(url), options });
      if (String(url).includes("oauth2.googleapis.com/token")) return jsonResponse(200, { access_token: "access-token" });
      if (String(url).includes("gmail.googleapis.com/gmail/v1/users/me/messages/send")) return jsonResponse(200, { id: "message-id" });
      throw new Error(`Unexpected request: ${url}`);
    };
    try {
      const oversized = await contactFunction.handler({
        httpMethod: "POST",
        body: JSON.stringify({ name: "Test", email: "reply@example.com", message: "x".repeat(8192) })
      });
      assert.equal(oversized.statusCode, 413);
      assert.equal(calls.length, 0);

      const invalid = await contactFunction.handler({
        httpMethod: "POST",
        body: JSON.stringify({ name: "Test", email: "not-an-email", message: "Hello" })
      });
      assert.equal(invalid.statusCode, 400);
      assert.equal(calls.length, 0);

      const sent = await contactFunction.handler({
        httpMethod: "POST",
        body: JSON.stringify({ name: "Test User", email: "reply@example.com", message: "Please reply." })
      });
      assert.equal(sent.statusCode, 200);
      assert.equal(JSON.parse(sent.body).sent, true);
      assert.equal(calls.length, 2);
      const gmailCall = calls.find(({ url }) => url.includes("gmail.googleapis.com"));
      const raw = JSON.parse(gmailCall.options.body).raw.replace(/-/g, "+").replace(/_/g, "/");
      const message = Buffer.from(raw, "base64").toString("utf8");
      const encodedBody = message.split("\r\n\r\n").at(-1);
      const messageBody = Buffer.from(encodedBody, "base64").toString("utf8");
      assert.match(message, /To: owner@example\.com/);
      assert.match(message, /Reply-To: reply@example\.com/);
      assert.match(messageBody, /Test User/);
      assert.match(messageBody, /Please reply\./);
      assert.doesNotMatch(calls.map(({ url }) => url).join(" "), /supabase|netlify/i);
    } finally {
      global.fetch = previousFetch;
    }
  });
});

test("access request falls back to a private email when Supabase is unavailable", async () => {
  await withEnvironment({
    SUPABASE_URL: "",
    SUPABASE_SERVICE_ROLE_KEY: "",
    SUPABASE_PUBLISHABLE_KEY: "",
    GMAIL_CLIENT_ID: "client-id",
    GMAIL_CLIENT_SECRET: "client-secret",
    GMAIL_REFRESH_TOKEN: "refresh-token",
    GMAIL_SENDER_EMAIL: "sender@example.com"
  }, async () => {
    const previousFetch = global.fetch;
    const calls = [];
    global.fetch = async (url, options = {}) => {
      calls.push({ url: String(url), options });
      if (String(url).includes("oauth2.googleapis.com/token")) return jsonResponse(200, { access_token: "access-token" });
      if (String(url).includes("gmail.googleapis.com/gmail/v1/users/me/messages/send")) return jsonResponse(200, { id: "message-id" });
      throw new Error(`Unexpected request: ${url}`);
    };
    try {
      const result = await accessRequestFunction.handler({
        httpMethod: "POST",
        body: JSON.stringify({
          name: "Test Applicant",
          email: "Applicant@example.com",
          consent: true,
          requestToken: "a".repeat(43)
        })
      });
      assert.equal(result.statusCode, 202);
      assert.deepEqual(JSON.parse(result.body), {
        sent: true,
        delivery: "email"
      });

      const gmailCall = calls.find(({ url }) => url.includes("gmail.googleapis.com"));
      const raw = JSON.parse(gmailCall.options.body).raw.replace(/-/g, "+").replace(/_/g, "/");
      const message = Buffer.from(raw, "base64").toString("utf8");
      const encodedBody = message.split("\r\n\r\n").at(-1);
      const messageBody = Buffer.from(encodedBody, "base64").toString("utf8");
      assert.match(message, /To: aliyujaxuli@gmail\.com/);
      assert.match(message, /Reply-To: applicant@example\.com/);
      assert.match(messageBody, /Name: Test Applicant/);
      assert.match(messageBody, /Email: applicant@example\.com/);
      assert.doesNotMatch(messageBody, new RegExp("a".repeat(43)));
      assert.equal(calls.length, 2);
    } finally {
      global.fetch = previousFetch;
    }
  });
});

test("access request reports failure when both database and email fallback are unavailable", async () => {
  await withEnvironment({
    SUPABASE_URL: "",
    SUPABASE_SERVICE_ROLE_KEY: "",
    SUPABASE_PUBLISHABLE_KEY: "",
    GMAIL_CLIENT_ID: "",
    GMAIL_CLIENT_SECRET: "",
    GMAIL_REFRESH_TOKEN: "",
    GMAIL_SENDER_EMAIL: ""
  }, async () => {
    const result = await accessRequestFunction.handler({
      httpMethod: "POST",
      body: JSON.stringify({
        name: "Test Applicant",
        email: "applicant@example.com",
        consent: true,
        requestToken: "b".repeat(43)
      })
    });
    assert.equal(result.statusCode, 503);
    assert.equal(JSON.parse(result.body).code, "ACCESS_REQUEST_DELIVERY_UNAVAILABLE");
    assert.match(JSON.parse(result.body).error, /couldn't save or email/i);
  });
});

test("invitation completion updates only the invited request matching its ID and email", async () => {
  await withEnvironment({
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test",
    SUPABASE_PUBLISHABLE_KEY: "publishable-test"
  }, async () => {
    const previousFetch = global.fetch;
    const calls = [];
    global.fetch = async (url, options = {}) => {
      const urlText = String(url);
      calls.push({ url: urlText, options });
      if (urlText.endsWith("/auth/v1/user")) return jsonResponse(200, { email: "invitee@example.com" });
      if (urlText.includes("/rest/v1/access_requests")) {
        return jsonResponse(200, [{ id: requestId, status: "completed" }]);
      }
      throw new Error(`Unexpected request: ${urlText}`);
    };
    try {
      const result = await accessRequestFunction.handler({
        httpMethod: "POST",
        headers: { authorization: "Bearer invitee-token" },
        body: JSON.stringify({ action: "complete", requestId })
      });
      assert.equal(result.statusCode, 200);
      const update = calls.find(({ url, options }) => url.includes("/rest/v1/access_requests") && options.method === "PATCH");
      const filters = new URL(update.url).searchParams;
      assert.equal(filters.get("id"), `eq.${requestId}`);
      assert.equal(filters.get("email"), "eq.invitee@example.com");
      assert.equal(filters.get("status"), "in.(invited,completed)");
    } finally {
      global.fetch = previousFetch;
    }
  });
});

test("public content endpoint reads only published owner-managed content", async () => {
  await withEnvironment({
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test",
    SUPABASE_PUBLISHABLE_KEY: "publishable-test"
  }, async () => {
    const previousFetch = global.fetch;
    const calls = [];
    global.fetch = async (url, options) => {
      const requestUrl = new URL(String(url));
      calls.push({ requestUrl, options });
      if (requestUrl.pathname.endsWith("/site_pages")) {
        return jsonResponse(200, [{
          page_key: "about",
          title: "About Skillex",
          content: { "hero-title": "A community of learners" },
          published_at: "2026-11-13T21:00:00Z"
        }]);
      }
      if (requestUrl.pathname.endsWith("/site_announcements")) {
        return jsonResponse(200, [{
          id: "announcement-id",
          title: "New feature",
          body: "Community discussions are available.",
          published_at: "2026-11-13T21:00:00Z"
        }]);
      }
      throw new Error(`Unexpected request: ${requestUrl}`);
    };
    try {
      const invalid = await publicContentFunction.handler({
        httpMethod: "GET",
        queryStringParameters: { resource: "page", page: "../admin" }
      });
      assert.equal(invalid.statusCode, 400);
      assert.equal(calls.length, 0);

      const pageResponse = await publicContentFunction.handler({
        httpMethod: "GET",
        queryStringParameters: { resource: "page", page: "about" }
      });
      assert.equal(pageResponse.statusCode, 200);
      assert.equal(JSON.parse(pageResponse.body).page.content["hero-title"], "A community of learners");
      assert.equal(calls[0].requestUrl.searchParams.get("published_at"), "not.is.null");
      assert.equal(calls[0].options.headers.apikey, "publishable-test");
      assert.equal(calls[0].options.headers.Authorization, undefined);

      const announcementResponse = await publicContentFunction.handler({
        httpMethod: "GET",
        queryStringParameters: { resource: "announcements" }
      });
      assert.equal(announcementResponse.statusCode, 200);
      assert.equal(JSON.parse(announcementResponse.body).announcements.length, 1);
      assert.equal(calls[1].requestUrl.searchParams.get("status"), "eq.published");
      assert.equal(calls[1].requestUrl.searchParams.get("published_at"), "not.is.null");
    } finally {
      global.fetch = previousFetch;
    }
  });
});
