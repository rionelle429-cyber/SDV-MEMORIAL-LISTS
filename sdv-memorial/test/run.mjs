import assert from "node:assert/strict";
process.env.JWT_SECRET = "test-secret";
process.env.ADMIN_USERNAME = "admin";
process.env.ADMIN_PASSWORD = "pw123";

const { sign, verify, safeEqual } = await import("../netlify/lib/auth.mjs");
const { handle, sanitize } = await import("../netlify/functions/members.mjs");
const login = (await import("../netlify/functions/login.mjs")).default;

// in-memory stand-in for the Netlify Blobs store
const mem = {};
const store = { get: async (k) => mem[k] ?? null, setJSON: async (k, v) => { mem[k] = JSON.parse(JSON.stringify(v)); } };
const call = (method, path, body, token) =>
  handle(new Request("http://x" + path, { method, headers: { ...(token ? { authorization: "Bearer " + token } : {}), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), store);

// tokens
const good = sign({ exp: Date.now() + 1000 }, "test-secret");
assert.ok(verify(good, "test-secret"));
assert.equal(verify(good, "other"), null);
assert.equal(verify(sign({ exp: Date.now() - 1 }, "test-secret"), "test-secret"), null);
assert.equal(verify(good.slice(0, -2) + "xx", "test-secret"), null);
assert.ok(safeEqual("a", "a") && !safeEqual("a", "b"));

// login
const lp = (u, p) => login(new Request("http://x/api/login", { method: "POST", body: JSON.stringify({ username: u, password: p }) }));
assert.equal((await lp("admin", "wrong")).status, 401);
const ok = await lp("admin", "pw123");
assert.equal(ok.status, 200);
const token = (await ok.json()).token;

// auth enforced
assert.equal((await call("GET", "/api/members")).status, 200);          // public read
assert.equal((await call("POST", "/api/members", { name: "A", deathDate: "2001" })).status, 401);
assert.equal((await call("DELETE", "/api/members/x", null, "bad.token")).status, 401);

// validation
assert.equal((await call("POST", "/api/members", { name: "", deathDate: "2001" }, token)).status, 400);
assert.equal((await call("POST", "/api/members", { name: "A", deathDate: "2001-13-01" }, token)).status, 400);
assert.equal((await call("POST", "/api/members", { name: "A", deathDate: "2001-02-30" }, token)).status, 400);

// CRUD
const created = await call("POST", "/api/members", { title: "Fr.", name: "John Doe", deathDate: "1999-05-04" }, token);
assert.equal(created.status, 201);
const m = await created.json();
assert.equal((await (await call("GET", "/api/members")).json()).length, 1);
const upd = await call("PUT", "/api/members/" + m.id, { name: "John Q Doe", deathDate: "1999-05-04" }, token);
assert.equal((await upd.json()).name, "John Q Doe");
assert.equal((await call("PUT", "/api/members/nope", { name: "x", deathDate: "2000" }, token)).status, 404);

// import dedupes
const imp = await (await call("POST", "/api/members/import", [{ name: "John Q Doe", deathDate: "1999-05-04" }, { name: "Jane", deathDate: "2010" }, { name: "" }], token)).json();
assert.deepEqual(imp, { added: 1, skipped: 2 });

// photo guard
assert.equal(sanitize({ name: "a", deathDate: "2000", photo: "http://evil/x.png" }).value.photo, "");

assert.equal((await call("DELETE", "/api/members/" + m.id, null, token)).status, 200);
assert.equal((await (await call("GET", "/api/members")).json()).length, 1);
console.log("All backend tests passed");
