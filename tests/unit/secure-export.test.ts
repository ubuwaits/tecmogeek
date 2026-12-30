import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { secureDocument } from "../../scripts/secure-export.mts";

const head = '<!doctype html><html><head><meta charSet="utf-8"/>';
const external = '<script src="/_next/static/main.js"></script>';
const body = 'self.__next_f.push([1, "a &amp; b"]);';
const inline = `<script>${body}</script>`;

it("authorizes exactly the page's inline scripts and the two Cloudflare beacon paths", () => {
  const html = `${head}${external}</head><body>${inline}${inline}</body></html>`;
  const page = secureDocument(html, "index.html");
  const meta = page.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)!;
  expect(page.indexOf(meta[0])).toBe(head.length);
  expect(page.replace(meta[0], "")).toBe(html);
  expect(meta[1].split("; ")).toEqual([
    "default-src 'self'",
    [
      "script-src 'self'",
      "https://static.cloudflareinsights.com/beacon.min.js",
      "https://static.cloudflareinsights.com/beacon.min.js/",
      `'sha256-${createHash("sha256").update(body).digest("base64")}'`,
    ].join(" "),
    "style-src 'self' 'unsafe-inline'",
    "frame-src 'none'",
    "worker-src 'none'",
  ]);
});

it("stops the build when the export no longer matches the expected document format", () => {
  expect(() => secureDocument(`<head>${inline}</head>`, "404.html")).toThrow("404.html");
  expect(() => secureDocument(`${head}${external}</head>`, "index.html")).toThrow("index.html");
});

it("preserves only the matching plain-text ownership verification document", () => {
  const file = "google123abc.html";
  const text = `google-site-verification: ${file}\n`;
  expect(secureDocument(text, file)).toBe(text);
  expect(() => secureDocument(text + inline, file)).toThrow(file);
});
