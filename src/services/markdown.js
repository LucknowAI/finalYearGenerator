import { Marked } from "marked";

// The AI's answer is untrusted text, so raw HTML is shown as plain text and
// only safe link/image URLs are rendered. This prevents injected scripts.

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const SAFE_URL = /^(https?:|mailto:|#)/i;

const marked = new Marked({
  gfm: true,
  renderer: {
    html(token) {
      return escapeHtml(token.text);
    },
    link(token) {
      const text = this.parser.parseInline(token.tokens);
      const href = (token.href || "").trim();
      if (!SAFE_URL.test(href)) return text;
      return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
    },
    image(token) {
      const src = (token.href || "").trim();
      if (!/^https?:/i.test(src)) return escapeHtml(token.text || "");
      return `<img src="${escapeHtml(src)}" alt="${escapeHtml(token.text || "")}" loading="lazy" />`;
    },
  },
});

export const renderMarkdown = (markdown) => marked.parse(markdown || "");
