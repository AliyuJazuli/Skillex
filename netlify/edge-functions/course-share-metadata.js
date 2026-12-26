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
  "social-media-clipping": {
    title: "Social Media Video Clipping",
    description: "Turn long-form videos into engaging, branded short clips for TikTok, Reels, Shorts, and LinkedIn."
  },
  "public-speaking": {
    title: "Public Speaking",
    description: "Build confidence, structure, and presence for presentations."
  },
  "video-editing": {
    title: "Video Editing",
    description: "Plan, cut, refine, and publish compelling short videos."
  },
  "business-strategies": {
    title: "Business Strategies",
    description: "Turn customer problems into clear strategies, testable offers, and measurable business decisions."
  },
  "self-improvement": {
    title: "Self Improvement",
    description: "Build sustainable habits, review progress, and improve study, work, and wellbeing through deliberate routines."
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
    ["property", "og:image:alt", "Skillex - learn practical skills and exchange knowledge with peers."],
    ["name", "twitter:card", "summary_large_image"],
    ["name", "twitter:title", pageTitle],
    ["name", "twitter:description", description],
    ["name", "twitter:image", shareImage],
    ["name", "twitter:image:alt", "Skillex - learn practical skills and exchange knowledge with peers."]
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
