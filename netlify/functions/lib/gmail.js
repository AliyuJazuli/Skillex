function isEmail(value) {
  return typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function encodeBase64Url(value) {
  return Buffer.from(value).toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function getGmailAccessToken() {
  const clientId = process.env.GMAIL_CLIENT_ID;
  const clientSecret = process.env.GMAIL_CLIENT_SECRET;
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN;
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Gmail delivery is missing Google OAuth configuration.");
  }

  const result = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token"
    })
  });
  if (!result.ok) {
    console.error("Google OAuth token request failed:", result.status);
    throw new Error("Gmail delivery could not be authorized.");
  }
  const token = await result.json();
  if (!token.access_token) throw new Error("Google did not return an access token.");
  return token.access_token;
}

async function sendGmailMessage({ senderEmail, recipientEmail, replyTo, subject, text }) {
  if (!isEmail(senderEmail) || !isEmail(recipientEmail) || (replyTo && !isEmail(replyTo))) {
    throw new Error("Gmail delivery requires valid sender and recipient addresses.");
  }
  if (typeof subject !== "string" || /[\r\n]/.test(subject)) {
    throw new Error("Gmail delivery requires a valid subject.");
  }

  const headers = [
    `From: Skillex <${senderEmail}>`,
    `To: ${recipientEmail}`,
    ...(replyTo ? [`Reply-To: ${replyTo}`] : []),
    `Subject: ${subject}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64"
  ];
  const raw = encodeBase64Url([
    ...headers,
    "",
    Buffer.from(text, "utf8").toString("base64")
  ].join("\r\n"));
  const accessToken = await getGmailAccessToken();
  const result = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ raw })
  });
  if (!result.ok) {
    console.error("Gmail message send failed:", result.status);
    throw new Error("Gmail could not send this message.");
  }
}

module.exports = { isEmail, sendGmailMessage };
