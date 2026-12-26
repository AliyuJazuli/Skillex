const { isEmail, sendGmailMessage } = require("./lib/gmail.js");

const response = (statusCode, body) => ({
  statusCode,
  headers: {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8"
  },
  body: JSON.stringify(body)
});

function getConfig() {
  const url = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !serviceRoleKey || !publishableKey) {
    throw new Error("Message reports are missing required Supabase environment variables.");
  }
  return { url: url.replace(/\/+$/, ""), serviceRoleKey, publishableKey };
}

function getBearerToken(event) {
  const authorization = event.headers?.authorization || event.headers?.Authorization || "";
  return authorization.replace(/^Bearer\s+/i, "");
}

function isUuid(value) {
  return typeof value === "string"
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

async function serviceRequest(config, pathname, options = {}) {
  const result = await fetch(`${config.url}${pathname}`, {
    ...options,
    headers: {
      apikey: config.serviceRoleKey,
      Authorization: `Bearer ${config.serviceRoleKey}`,
      "Content-Type": "application/json",
      ...options.headers
    }
  });
  const text = await result.text();
  if (!result.ok) throw new Error(`Message report Supabase operation failed (${result.status}).`);
  return text ? JSON.parse(text) : null;
}

async function emailReportFallback(report) {
  const senderEmail = process.env.GMAIL_SENDER_EMAIL?.trim();
  const recipientEmail = process.env.CONTACT_RECIPIENT_EMAIL?.trim() || "aliyujaxuli@gmail.com";
  await sendGmailMessage({
    senderEmail,
    recipientEmail,
    subject: "Skillex private message report",
    text: [
      "A Skillex member submitted a private message report.",
      "",
      `Reason: ${report.reason}`,
      `Details: ${report.details || "No extra details"}`,
      `Reporter ID: ${report.reporterId}`,
      `Reported user ID: ${report.reportedUserId}`,
      `Exchange request ID: ${report.requestId}`,
      `Message ID: ${report.messageId || "Not attached"}`
    ].join("\r\n")
  });
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return response(405, { error: "Use POST to submit a private message report." });

  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return response(400, { error: "Enter valid report details." });
  }

  const reasons = new Set(["harassment", "spam", "scam", "unsafe", "other"]);
  const reporterId = typeof body.reporterId === "string" ? body.reporterId : "";
  const reportedUserId = typeof body.reportedUserId === "string" ? body.reportedUserId : "";
  const requestId = typeof body.requestId === "string" ? body.requestId : "";
  const messageId = typeof body.messageId === "string" ? body.messageId : "";
  const reason = typeof body.reason === "string" ? body.reason : "";
  const details = typeof body.details === "string" ? body.details.trim() : "";
  if (!isUuid(reporterId) || !isUuid(reportedUserId) || !isUuid(requestId)
    || reporterId === reportedUserId || !reasons.has(reason)
    || details.length > 1000
    || (messageId && !isUuid(messageId))) {
    return response(400, { error: "Choose a valid report reason and keep extra details under 1,000 characters." });
  }

  try {
    const config = getConfig();
    const accessToken = getBearerToken(event);
    if (!accessToken) return response(401, { error: "Sign in before reporting a message." });

    const authResult = await fetch(`${config.url}/auth/v1/user`, {
      headers: {
        apikey: config.publishableKey,
        Authorization: `Bearer ${accessToken}`
      }
    });
    if (!authResult.ok) return response(401, { error: "Your session has expired. Sign in and try again." });
    const authUser = await authResult.json();
    if (authUser.id !== reporterId) return response(403, { error: "The report must come from the signed-in account." });

    const requestQuery = new URLSearchParams({
      select: "id,requester_id,receiver_id,status,accepted_at",
      id: `eq.${requestId}`,
      limit: "1"
    });
    const [exchange] = await serviceRequest(config, `/rest/v1/swap_requests?${requestQuery}`);
    if (!exchange
      || !exchange.accepted_at
      || exchange.status !== "accepted"
      || ![exchange.requester_id, exchange.receiver_id].includes(reporterId)
      || ![exchange.requester_id, exchange.receiver_id].includes(reportedUserId)) {
      return response(403, { error: "You can report only a partner in an accepted exchange." });
    }

    if (messageId) {
      const messageQuery = new URLSearchParams({
        select: "id,sender_id,swap_request_id",
        id: `eq.${messageId}`,
        limit: "1"
      });
      const [message] = await serviceRequest(config, `/rest/v1/swap_messages?${messageQuery}`);
      if (!message || message.sender_id !== reportedUserId || message.swap_request_id !== requestId) {
        return response(400, { error: "The reported message does not belong to this exchange or member." });
      }
    }

    const [report] = await serviceRequest(config, "/rest/v1/swap_message_reports", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        reporter_id: reporterId,
        reported_user_id: reportedUserId,
        swap_request_id: requestId,
        message_id: messageId || null,
        reason,
        details: details || null
      })
    });
    return response(201, { report });
  } catch (error) {
    console.error("Private message report function failed:", error);
    try {
      await emailReportFallback({ reporterId, reportedUserId, requestId, messageId, reason, details });
      return response(202, { sent: true, delivery: "email" });
    } catch (emailError) {
      console.error("Private message report email fallback failed:", emailError);
      return response(503, { code: "REPORT_DELIVERY_UNAVAILABLE", error: "The report could not be sent. Please try the email fallback or contact the team." });
    }
  }
};
