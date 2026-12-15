import { sign, safeEqual, json } from "../lib/auth.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const { ADMIN_USERNAME, ADMIN_PASSWORD, JWT_SECRET } = process.env;
  if (!ADMIN_USERNAME || !ADMIN_PASSWORD || !JWT_SECRET) {
    return json(
      { error: "Admin login is not configured. Set ADMIN_USERNAME, ADMIN_PASSWORD and JWT_SECRET in Netlify." },
      500
    );
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Bad request" }, 400);
  }

  const okUser = safeEqual(body.username || "", ADMIN_USERNAME);
  const okPass = safeEqual(body.password || "", ADMIN_PASSWORD);
  if (!(okUser && okPass)) {
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    return json({ error: "Invalid username or password" }, 401);
  }

  const exp = Date.now() + 12 * 60 * 60 * 1000; // 12 hours
  return json({ token: sign({ sub: "admin", exp }, JWT_SECRET), exp });
};

export const config = { path: "/api/login" };
