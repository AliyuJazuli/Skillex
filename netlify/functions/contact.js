const { isEmail, sendGmailMessage } = require("./lib/gmail.js");

const response = (statusCode, body) => ({
  statusCode,
  headers: {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8"
  },
  body: JSON.stringify(body)
});

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return response(405, { error: "Use POST to send a contact message." });
  const rawBody = event.body || "";
  if (Buffer.byteLength(rawBody, "utf8") > 8192) {
    return response(413, { error: "This contact message is too large." });
  }
  let body;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return response(400, { error: "Enter valid contact details and try again." });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const senderEmail = process.env.GMAIL_SENDER_EMAIL?.trim();
  const recipientEmail = process.env.CONTACT_RECIPIENT_EMAIL?.trim() || "aliyujaxuli@gmail.com";
  if (!name || name.length > 80 || !isEmail(email) || !message || message.length > 2000
    || body.company || body.botField) {
    return response(400, { error: "Complete the required fields with valid details before sending." });
  }
  if (!isEmail(senderEmail) || !isEmail(recipientEmail)) {
    console.error("Contact email delivery is missing a valid sender or recipient address.");
    return response(503, { error: "Contact messages are temporarily unavailable. Please try again later." });
  }

  try {
    await sendGmailMessage({
      senderEmail,
      recipientEmail,
      replyTo: email,
      subject: "Contact message from Skillex",
      text: [
        "A new message was sent from the Skillex contact form.",
        "",
        `Name: ${name}`,
        `Email: ${email}`,
        "",
        message
      ].join("\r\n")
    });
    return response(200, { sent: true });
  } catch (error) {
    console.error("Skillex contact message delivery failed:", error);
    return response(503, { error: "We couldn't send your message right now. Please try again later." });
  }
};
