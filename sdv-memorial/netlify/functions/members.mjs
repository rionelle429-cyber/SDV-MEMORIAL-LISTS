import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";
import { requireAdmin, json } from "../lib/auth.mjs";

const KEY = "members";
const DATE_RE = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;

const s = (v, max) => String(v ?? "").trim().slice(0, max);

function validDate(str) {
  const m = DATE_RE.exec(str);
  if (!m) return false;
  const [, y, mo, d] = m;
  if (mo && (+mo < 1 || +mo > 12)) return false;
  if (d) {
    const dt = new Date(Date.UTC(+y, +mo - 1, +d));
    if (dt.getUTCMonth() !== +mo - 1) return false;
  }
  return true;
}

export function sanitize(m) {
  const out = {
    title: s(m.title, 30),
    name: s(m.name, 120),
    birthDate: s(m.birthDate, 10),
    deathDate: s(m.deathDate, 10),
    birthPlace: s(m.birthPlace, 120),
    deathPlace: s(m.deathPlace, 120),
    professionYear: s(m.professionYear, 4),
    ministry: s(m.ministry, 200),
    biography: s(m.biography, 3000),
    photo:
      typeof m.photo === "string" && m.photo.startsWith("data:image/") && m.photo.length <= 200000
        ? m.photo
        : "",
  };
  if (!out.name) return { error: "Name is required." };
  if (!validDate(out.deathDate)) return { error: "Date of death must be YYYY, YYYY-MM or YYYY-MM-DD." };
  if (out.birthDate && !validDate(out.birthDate)) return { error: "Date of birth must be YYYY, YYYY-MM or YYYY-MM-DD." };
  if (out.professionYear && !/^\d{4}$/.test(out.professionYear)) return { error: "Profession year must be a 4-digit year." };
  return { value: out };
}

export async function handle(req, store) {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/members\/?/, "").split("/").filter(Boolean);
  const id = parts[0];

  const read = async () => (await store.get(KEY, { type: "json" })) || [];
  const write = (list) => store.setJSON(KEY, list);

  // Public: anyone can read the memorial list.
  if (req.method === "GET" && !id) return json(await read());

  // Everything below needs a valid admin token.
  if (!requireAdmin(req)) return json({ error: "Not authorised" }, 401);

  let body = null;
  if (req.method === "POST" || req.method === "PUT") {
    try {
      body = await req.json();
    } catch {
      return json({ error: "Bad request" }, 400);
    }
  }

  // Bulk import: POST /api/members/import  (array of members)
  if (req.method === "POST" && id === "import") {
    if (!Array.isArray(body)) return json({ error: "Expected a JSON array." }, 400);
    const list = await read();
    const seen = new Set(list.map((m) => `${m.name.toLowerCase()}|${m.deathDate}`));
    let added = 0, skipped = 0;
    for (const raw of body) {
      const { value } = sanitize(raw || {});
      if (!value || seen.has(`${value.name.toLowerCase()}|${value.deathDate}`)) { skipped++; continue; }
      const now = new Date().toISOString();
      list.push({ id: crypto.randomUUID(), ...value, createdAt: now, updatedAt: now });
      seen.add(`${value.name.toLowerCase()}|${value.deathDate}`);
      added++;
    }
    await write(list);
    return json({ added, skipped });
  }

  if (req.method === "POST" && !id) {
    const { value, error } = sanitize(body);
    if (error) return json({ error }, 400);
    const list = await read();
    const now = new Date().toISOString();
    const member = { id: crypto.randomUUID(), ...value, createdAt: now, updatedAt: now };
    list.push(member);
    await write(list);
    return json(member, 201);
  }

  if (req.method === "PUT" && id) {
    const { value, error } = sanitize(body);
    if (error) return json({ error }, 400);
    const list = await read();
    const i = list.findIndex((m) => m.id === id);
    if (i < 0) return json({ error: "Not found" }, 404);
    list[i] = { ...list[i], ...value, updatedAt: new Date().toISOString() };
    await write(list);
    return json(list[i]);
  }

  if (req.method === "DELETE" && id) {
    const list = await read();
    const next = list.filter((m) => m.id !== id);
    if (next.length === list.length) return json({ error: "Not found" }, 404);
    await write(next);
    return json({ ok: true });
  }

  return json({ error: "Method not allowed" }, 405);
}

export default async (req) => handle(req, getStore("sdv-memorial"));

export const config = { path: ["/api/members", "/api/members/*"] };
