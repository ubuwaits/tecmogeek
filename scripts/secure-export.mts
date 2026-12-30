import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse, type DefaultTreeAdapterMap } from "parse5";

// Cloudflare injects its beacon with an optional version path and reports to /cdn-cgi/rum.
const beacon = "https://static.cloudflareinsights.com/beacon.min.js";

export function secureDocument(html: string, file: string) {
  // The Search Console verification file must remain plain text.
  if (/^google[a-f0-9]+\.html$/.test(file) && html.trim() === `google-site-verification: ${file}`) {
    return html;
  }

  const hashes = new Set<string>();
  function visit(node: DefaultTreeAdapterMap["node"]) {
    if ("tagName" in node && node.tagName === "script" && !node.attrs.some(attr => attr.name === "src")) {
      const body = node.childNodes.map(child => "value" in child ? child.value : "").join("");
      hashes.add(`'sha256-${createHash("sha256").update(body).digest("base64")}'`);
    }
    if ("childNodes" in node) node.childNodes.forEach(visit);
  }
  visit(parse(html));

  // Keep the charset first and enforce the policy before any preload or script.
  const head = /<head>\s*<meta charset="utf-8"\s*\/?>/i;
  if (!head.test(html) || !hashes.size) {
    throw new Error(`Unexpected Next.js document in ${file}: missing charset or inline scripts`);
  }
  const policy = [
    "default-src 'self'",
    `script-src 'self' ${beacon} ${beacon}/ ${[...hashes].join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "frame-src 'none'",
    "worker-src 'none'",
  ].join("; ");
  return html.replace(head, prefix => `${prefix}<meta http-equiv="Content-Security-Policy" content="${policy}">`);
}

if (import.meta.main) {
  for (const file of readdirSync("out", { recursive: true, encoding: "utf8" })) {
    if (!file.endsWith(".html")) continue;
    const path = join("out", file);
    writeFileSync(path, secureDocument(readFileSync(path, "utf8"), file));
  }
}
