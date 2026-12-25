const syntaxHighlight = require("@11ty/eleventy-plugin-syntaxhighlight");
const { execFileSync } = require("child_process");
const markdownIt = require("markdown-it");
const markdownItAttrs = require("markdown-it-attrs");
const markdownItAnchor = require("markdown-it-anchor");
const pluginTOC = require("@uncenter/eleventy-plugin-toc").default;
const markdownItMath = require("markdown-it-math");
const markdownItRuby = require("markdown-it-ruby");
const markdownItImageFigures = require("markdown-it-image-figures");
const { eleventyImageTransformPlugin } = require("@11ty/eleventy-img");

module.exports = function (eleventyConfig) {
  // Configure Markdown-It
  const markdownLibrary = markdownIt({
    html: true,
    breaks: true,
    linkify: true,
  })
    .use(markdownItAttrs)
    .use(markdownItAnchor)
    .use(markdownItMath)
    .use(markdownItRuby)
    // An image alone in its paragraph becomes a <figure>; its "title" becomes the caption
    .use(markdownItImageFigures, { figcaption: "title" })
    .enable(["table", "inline"]);

  // Tell the browser how wide smaller photos show, so it downloads a small file for them
  const renderImage = markdownLibrary.renderer.rules.image;
  markdownLibrary.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const classes = (token.attrGet("class") || "").split(" ");
    if (classes.includes("thumb")) token.attrSet("sizes", "240px");
    if (classes.includes("medium")) token.attrSet("sizes", "(max-width: 512px) 100vw, 480px");
    if (env.inGallery) token.attrSet("sizes", "(max-width: 768px) 50vw, 260px");
    return renderImage(tokens, idx, options, env, self);
  };

  eleventyConfig.setLibrary("md", markdownLibrary);

  // {% gallery %} one image per line {% endgallery %}: a grid of thumbnails (click to expand)
  eleventyConfig.addPairedShortcode("gallery", (content) => {
    const figures = content
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => markdownLibrary.render(line, { inGallery: true }).trim());
    // No blank lines, so Markdown keeps the whole gallery as one HTML block
    return `<div class="gallery">${figures.join("")}</div>`;
  });

  // Plugins
  eleventyConfig.addPlugin(syntaxHighlight);
  // Every <img> becomes a resized, modern-format <picture> with lazy loading and its size reserved.
  // Photos next to a note (notes/<name>/photo.jpg) are written next to its page; the originals,
  // with their camera metadata (GPS), are never published.
  eleventyConfig.addPlugin(eleventyImageTransformPlugin, {
    formats: ["avif", "webp", "auto"], // "auto": the fallback keeps the original format (PNG keeps transparency)
    widths: [480, 960, 1600],
    // Keep every frame of an animated GIF; such images then skip AVIF (it can't animate here)
    // and come out as animated WebP with a GIF fallback
    sharpOptions: { animated: true },
    defaultAttributes: {
      loading: "lazy",
      decoding: "async",
      sizes: "(max-width: 768px) 100vw, 768px",
    },
  });
  eleventyConfig.addPlugin(pluginTOC, {
    tags: ["h1", "h2", "h3"],
    wrapper: (toc) => `<div class="toc">${toc}</div>`,
  });

  // Pages are lang="zh-CN", so Japanese would render in a Chinese font. Mark kana (and a <ruby>
  // whose reading is kana) as lang="ja" so it gets a Japanese font. Kanji outside ruby stay Chinese:
  // in mixed notes there's no telling 都是ぷ (Chinese, then kana) from 開ける (one Japanese word).
  const japaneseRun = /[\p{sc=Hira}\p{sc=Kana}ー・〜～]*[\p{sc=Hira}\p{sc=Kana}][\p{sc=Hira}\p{sc=Kana}ー・〜～]*/gu;
  const kana = /[\p{sc=Hira}\p{sc=Kana}]/u;
  // Whole elements to leave alone, comments, and tags (a quoted attribute may contain ">");
  // the text between them is what gets marked
  const token = /<(script|style|pre|code|textarea|title)\b[\s\S]*?<\/\1>|<ruby>[\s\S]*?<\/ruby>|<!--[\s\S]*?-->|<(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
  const markJapanese = (text) => text.replace(japaneseRun, '<span lang="ja">$&</span>');
  eleventyConfig.addTransform("lang-ja", function (content) {
    if (!(this.page.outputPath || "").endsWith(".html") || !kana.test(content)) return content;
    let out = "";
    let last = 0;
    for (const m of content.matchAll(token)) {
      out += markJapanese(content.slice(last, m.index));
      const t = m[0];
      out += t.startsWith("<ruby>") && kana.test(t.match(/<rt>([\s\S]*?)<\/rt>/)?.[1] || "")
        ? t.replace("<ruby>", '<ruby lang="ja">')
        : t;
      last = m.index + t.length;
    }
    return out + markJapanese(content.slice(last));
  });

  // `draft: true` in front matter: shown by `npx eleventy --serve`, left out of the published build
  eleventyConfig.addPreprocessor("drafts", "*", (data) => {
    if (data.draft && process.env.ELEVENTY_RUN_MODE === "build") return false;
  });

  // Passthrough files
  eleventyConfig.addPassthroughCopy("assets");
  // Browsers and crawlers ask for /favicon.ico by default; assets/favicon.svg is the source
  eleventyConfig.addPassthroughCopy("favicon.ico");
  // Points crawlers at /sitemap.xml (built from sitemap.njk)
  eleventyConfig.addPassthroughCopy("robots.txt");

  // Repo docs and agent instructions, not pages
  eleventyConfig.ignores.add("AGENTS.md");
  eleventyConfig.ignores.add("README.md");

  // Global data
  eleventyConfig.addGlobalData("currentYear", new Date().getFullYear());
  // Appended to local CSS URLs so a deploy isn't hidden behind the CDN's 4-hour browser cache
  eleventyConfig.addGlobalData("buildVersion", Date.now().toString(36));

  // Notes collection — sorted by git last-commit date so order is consistent in CI/deployment
  const gitLastModified = (inputPath) => {
    try {
      const out = execFileSync("git", ["log", "-1", "--format=%ct", "--", inputPath]).toString().trim();
      return out ? parseInt(out, 10) : 0;
    } catch { return 0; }
  };

  // Dates as YYYY-MM-DD. Front matter dates are read as UTC, so format in UTC to keep the day as written.
  eleventyConfig.addFilter("isoDay", (date) => new Date(date).toISOString().slice(0, 10));
  // Page URLs keep their Chinese characters; percent-encode them for absolute links (canonical).
  // Segment by segment, so a "#" or "?" in a name (notes/C#) is escaped too and the "/" are kept.
  eleventyConfig.addFilter("encodeUrlPath", (url) => url.split("/").map(encodeURIComponent).join("/"));
  // Day of a note's last commit (in the committer's time zone); empty for a file not committed yet
  eleventyConfig.addFilter("gitLastModifiedDay", (inputPath) => {
    try {
      return execFileSync("git", ["log", "-1", "--format=%cs", "--", inputPath]).toString().trim();
    } catch { return ""; }
  });

  eleventyConfig.addCollection("notes", function(collectionApi) {
    // A note is a single file (notes/name.md) or, when it has photos, a folder (notes/name/index.md)
    return collectionApi.getFilteredByGlob(["notes/*.md", "notes/*/index.md"]).sort((a, b) =>
      gitLastModified(b.inputPath) - gitLastModified(a.inputPath)
    );
  });
};
