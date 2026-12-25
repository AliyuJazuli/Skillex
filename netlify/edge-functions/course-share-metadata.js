const siteOrigin = "https://skillex-hydev.netlify.app";
const shareImage = `${siteOrigin}/assets/skillex-social.png`;
const courses = {
  "html-css": {
    title: "HTML & CSS",
    description: "Build reliable, modern web layouts and ship polished pages that work across devices."
  },
  javascript: {
    title: "JavaScript",
    description: "Add real interactions to web apps so interfaces feel responsive and production-ready."
  },
  python: {
    title: "Python",
    description: "Use Python to solve practical problems and automate repetitive work with confidence."
  },
  "ai-automation": {
    title: "AI Automation",
    description: "Learn how to use AI tools to automate repetitive work, generate content, and improve business workflows."
  },
  "ai-prompt-engineering": {
    title: "AI Prompt Engineering",
    description: "Master the art of crafting prompts that produce better answers, clearer outputs, and more reliable AI results."
  },
  uiux: {
    title: "UI/UX Design",
    description: "Shape better digital experiences with research-backed decisions and elegant product flows."
  },
  "graphic-design": {
    title: "Graphic Design",
    description: "Learn how layout, color, and typography create memorable visual stories for brands and products."
  },
  photography: {
    title: "Photography",
    description: "Develop a professional eye for light, framing, and storytelling through real-world shooting exercises."
  },
  mathematics: {
    title: "Mathematics",
    description: "Strengthen problem solving with clear methods and peer explanation."
  },
  "public-speaking": {
    title: "Public Speaking",
    description: "Build confidence, structure, and presence for presentations."
  },
  "video-editing": {
    title: "Video Editing",
    description: "Plan, cut, refine, and publish compelling short videos."
  },
  html: {
    title: "HTML",
    description: "Learn the semantic structure that makes every web page readable and accessible."
  },
  css: {
    title: "CSS",
    description: "Style pages with modern layouts, responsive design, and purposeful motion."
  },
  kotlin: {
    title: "Kotlin",
    description: "Learn Kotlin syntax, object-oriented thinking, and Android-ready foundations."
  },
  "mobile-app-development": {
    title: "Mobile App Development",
    description: "Design and build mobile experiences that solve a real user need."
  },
  entrepreneurship: {
    title: "Entrepreneurship",
    description: "Validate ideas, understand customers, and plan a small sustainable venture."
  },
  "communication-skills": {
    title: "Communication Skills",
    description: "Communicate clearly in conversations, writing, and collaborative work."
  }
};

function escapeAttribute(value) {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function replaceMeta(html, attribute, name, content) {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const tag = new RegExp(`<meta\\s+${attribute}=["']${escapedName}["'][^>]*>`, "i");
  return html.replace(tag, `<meta ${attribute}="${name}" content="${escapeAttribute(content)}" />`);
}

export default async function courseShareMetadata(request, context) {
  if (request.method !== "GET") return context.next();

  const url = new URL(request.url);
  const course = courses[url.searchParams.get("skill")];
  if (!course) return context.next();

  const response = await context.next();
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/html")) return response;

  const pageTitle = `Skillex | Learn ${course.title}`;
  const description = `${course.description} Follow practical lessons and build a project on Skillex.`;
  const canonicalUrl = `${siteOrigin}/skill.html?skill=${encodeURIComponent(url.searchParams.get("skill"))}`;
  let html = await response.text();

  html = html.replace(/<title>[^<]*<\/title>/i, `<title>${escapeAttribute(pageTitle)}</title>`);
  html = html.replace(
    /<link\s+rel=["']canonical["'][^>]*>/i,
    `<link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />`
  );

  [
    ["name", "description", description],
    ["property", "og:title", pageTitle],
    ["property", "og:description", description],
    ["property", "og:url", canonicalUrl],
    ["property", "og:image", shareImage],
    ["property", "og:image:type", "image/png"],
    ["property", "og:image:width", "1200"],
    ["property", "og:image:height", "630"],
    ["property", "og:image:alt", "Skillex — learn practical skills and exchange knowledge with peers."],
    ["name", "twitter:card", "summary_large_image"],
    ["name", "twitter:title", pageTitle],
    ["name", "twitter:description", description],
    ["name", "twitter:image", shareImage],
    ["name", "twitter:image:alt", "Skillex — learn practical skills and exchange knowledge with peers."]
  ].forEach(([attribute, name, value]) => {
    html = replaceMeta(html, attribute, name, value);
  });

  const headers = new Headers(response.headers);
  headers.set("cache-control", "public, max-age=0, must-revalidate");
  return new Response(html, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

export const config = { path: "/skill.html" };
