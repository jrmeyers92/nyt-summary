require("dotenv").config();
const Anthropic = require("@anthropic-ai/sdk");
const { Resend } = require("resend");

const NYT_TOP_STORIES_URL = `https://api.nytimes.com/svc/topstories/v2/home.json?api-key=${process.env.NYT_API_KEY}`;
const MAX_ARTICLES = 20;

async function fetchTopStories() {
  const res = await fetch(NYT_TOP_STORIES_URL);
  if (!res.ok)
    throw new Error(`NYT API error: ${res.status} ${res.statusText}`);
  const data = await res.json();
  return data.results.slice(0, MAX_ARTICLES).map((a) => ({
    title: a.title,
    abstract: a.abstract,
    url: a.url,
    section: a.section,
    byline: a.byline,
  }));
}

async function generateDigest(articles) {
  const client = new Anthropic();

  const articleList = articles
    .map(
      (a, i) =>
        `${i + 1}. [${a.section}] ${a.title}\n   ${a.byline}\n   ${a.abstract}\n   ${a.url}`,
    )
    .join("\n\n");

  const stream = client.messages.stream({
    model: "claude-haiku-4-5",
    max_tokens: 2048,
    system: `You are a sharp, concise news editor. Your job is to write a daily morning digest email.
Write in plain, direct prose — no fluff. Group stories by theme where it makes sense.
For each story include a 1-2 sentence takeaway and the URL. End with a 2-3 sentence "Big Picture" summary.`,
    messages: [
      {
        role: "user",
        content: `Here are today's top stories from the New York Times. Write a morning digest:\n\n${articleList}`,
      },
    ],
  });

  const message = await stream.finalMessage();
  return message.content.find((b) => b.type === "text")?.text ?? "";
}

async function sendEmail(digest) {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  const { error } = await resend.emails.send({
    from: process.env.EMAIL_FROM,
    to: process.env.EMAIL_TO,
    subject: `Morning Digest — ${today}`,
    text: digest,
  });

  if (error) throw new Error(`Resend error: ${JSON.stringify(error)}`);
}

async function main() {
  console.log("Fetching top stories...");
  const articles = await fetchTopStories();
  console.log(`Got ${articles.length} articles`);

  console.log("Generating digest...");
  const digest = await generateDigest(articles);
  console.log("Digest generated");

  console.log("Sending email...");
  await sendEmail(digest);
  console.log("Done!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
