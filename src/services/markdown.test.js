import { renderMarkdown } from "./markdown";

test("renders normal markdown", () => {
  const html = renderMarkdown("## Title\n\n- **bold** item");
  expect(html).toContain("<h2");
  expect(html).toContain("<strong>bold</strong>");
});

test("raw HTML from the AI is escaped, not executed", () => {
  const html = renderMarkdown('<img src=x onerror="alert(1)">\n\n<script>alert(1)</script>');
  expect(html).not.toContain("<img");
  expect(html).not.toContain("<script");
  expect(html).toContain("&lt;script&gt;");
});

test("javascript: links are not rendered as links", () => {
  const html = renderMarkdown("[click](javascript:alert(1))");
  expect(html).not.toContain("<a");
  expect(html).toContain("click");
});

test("safe links open in a new tab", () => {
  const html = renderMarkdown("[Kaggle](https://www.kaggle.com)");
  expect(html).toContain('href="https://www.kaggle.com"');
  expect(html).toContain('rel="noopener noreferrer"');
});
