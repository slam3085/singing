import { readFileSync } from "node:fs";

export function extractScript(html) {
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  if (!m) throw new Error("no <script> in index.html");
  return m[1];
}

export { readFileSync };
