const syntaxHighlight = require("@11ty/eleventy-plugin-syntaxhighlight");
const { execSync } = require("child_process");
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
    if ((token.attrGet("class") || "").split(" ").includes("thumb")) token.attrSet("sizes", "240px");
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

  // Passthrough files
  eleventyConfig.addPassthroughCopy("assets");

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
      const out = execSync(`git log -1 --format=%ct -- ${JSON.stringify(inputPath)}`).toString().trim();
      return out ? parseInt(out, 10) : 0;
    } catch { return 0; }
  };

  eleventyConfig.addCollection("notes", function(collectionApi) {
    // A note is a single file (notes/name.md) or, when it has photos, a folder (notes/name/index.md)
    return collectionApi.getFilteredByGlob(["notes/*.md", "notes/*/index.md"]).sort((a, b) =>
      gitLastModified(b.inputPath) - gitLastModified(a.inputPath)
    );
  });
};
