import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";

// The blog releases one scheduled post a day (posts.tsx publishedPosts). Keep the queue gap-free and complete.
const dir = new URL("../src/components/blog/entries/", import.meta.url);
const entries = readdirSync(dir)
  .filter((f) => f.endsWith(".tsx"))
  .map((f) => {
    const src = readFileSync(new URL(f, dir), "utf8");
    const field = (k) => src.match(new RegExp(`\\n  ${k}: "([^"]+)"`))?.[1];
    return { file: f, slug: field("slug"), date: field("date"), keyword: field("keyword"), image: field("image") };
  });
const index = readFileSync(new URL("index.ts", dir), "utf8");

test("scheduled posts: one a day, no gaps, every file listed, with keyword and cover", () => {
  const dates = entries.map((e) => e.date).sort();
  assert.equal(new Set(dates).size, dates.length, "two posts share a date");
  for (let i = 1; i < dates.length; i++) {
    const gap = (Date.parse(dates[i]) - Date.parse(dates[i - 1])) / 864e5;
    assert.equal(gap, 1, `gap between ${dates[i - 1]} and ${dates[i]}`);
  }
  for (const e of entries) {
    assert.equal(e.file, `${e.slug}.tsx`, e.file);
    assert.ok(e.keyword, `${e.file} keyword`);
    assert.equal(e.image, `/blog/${e.slug}.webp`, e.file);
    assert.ok(existsSync(new URL(`../public${e.image}`, import.meta.url)), `${e.file} cover missing`);
    assert.ok(index.includes(`./${e.slug}"`), `${e.file} not listed in entries/index.ts`);
  }
});
