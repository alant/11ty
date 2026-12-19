const syntaxHighlight = require("@11ty/eleventy-plugin-syntaxhighlight");
const { execSync } = require("child_process");
const markdownIt = require("markdown-it");
const markdownItAttrs = require("markdown-it-attrs");
const markdownItAnchor = require("markdown-it-anchor");
const pluginTOC = require("@uncenter/eleventy-plugin-toc").default;
const markdownItMath = require("markdown-it-math");
const markdownItRuby = require("markdown-it-ruby");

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
    .enable(["table", "inline"]);

  eleventyConfig.setLibrary("md", markdownLibrary);

  // Plugins
  eleventyConfig.addPlugin(syntaxHighlight);
  eleventyConfig.addPlugin(pluginTOC, {
    tags: ["h1", "h2", "h3"],
    wrapper: (toc) => `<div class="toc">${toc}</div>`,
  });

  // Passthrough files
  eleventyConfig.addPassthroughCopy("assets");

  // Agent instructions, not a page
  eleventyConfig.ignores.add("AGENTS.md");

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
    return collectionApi.getFilteredByGlob("notes/*.md").sort((a, b) =>
      gitLastModified(b.inputPath) - gitLastModified(a.inputPath)
    );
  });
};
