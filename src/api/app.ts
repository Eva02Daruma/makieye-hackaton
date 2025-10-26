import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { z } from "zod/v3";
import { FaceProfileSchema, type FaceProfile } from "./types";
import { analyzeFaceShape } from "../components/makeupComps/faceAnalysis";

// Simple in-memory store for POC (resets on deploy)
// In production, migrate to Durable Object/D1/KV.
const g = globalThis as unknown as {
  __MAKIEYE_DB?: {
    profiles: Map<string, FaceProfile>;
    steps: Map<string, Array<{ ts: string; step: string; detail?: string }>>;
    photos?: Map<string, { image: string; at: string }>;
  };
};
if (!g.__MAKIEYE_DB) {
  g.__MAKIEYE_DB = { profiles: new Map(), steps: new Map(), photos: new Map() };
}

const app = new Hono();

// Helpers: base64url and crypto utilities
function b64url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let str = "";
  for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]);
  // @ts-ignore btoa is global in Workers
  const b64 = btoa(str);
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function pbkdf2(
  password: string,
  salt: Uint8Array,
  iterations = 150_000,
  length = 32
): Promise<ArrayBuffer> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  // Copy to a standalone ArrayBuffer to satisfy strict BufferSource typing in some TS setups
  const saltBuf = new ArrayBuffer(salt.byteLength);
  new Uint8Array(saltBuf).set(salt);
  return await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBuf, iterations },
    key,
    length * 8
  );
}

async function hmacSHA256(secret: string, data: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return b64url(sig);
}

function b64urlToBytes(s: string): Uint8Array {
  const pad = s.length % 4 === 2 ? "==" : s.length % 4 === 3 ? "=" : "";
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + pad;
  // @ts-ignore atob is global in Workers
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function timingSafeEq(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let v = 0;
  for (let i = 0; i < a.length; i++) v |= a[i] ^ b[i];
  return v === 0;
}

function maskEmail(e: string): string {
  try {
    const [u, d] = e.split("@");
    if (!u || !d) return e;
    if (u.length <= 2) return `${u[0] || ""}*` + `@${d}`;
    return `${u[0]}${"*".repeat(Math.max(1, u.length - 2))}${u[u.length - 1]}@${d}`;
  } catch {
    return e;
  }
}

function getSecret(c: any): string {
  const secret = String((c.env as any)?.SESSION_SECRET || "").trim();
  return secret || "dev-secret-change-me";
}

function signSession(
  userId: string,
  maxAgeSec = 60 * 60 * 24 * 30
): { value: string; expires: number } {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + maxAgeSec;
  const data = `${userId}.${exp}`;
  return { value: data, expires: exp };
}

async function withSignature(secret: string, value: string): Promise<string> {
  const sig = await hmacSHA256(secret, value);
  return `${value}.${sig}`;
}

async function verifySession(
  secret: string,
  cookie: string | null
): Promise<string | null> {
  if (!cookie) return null;
  const parts = cookie.split(".");
  if (parts.length !== 3) return null;
  const [uid, expStr, sig] = parts;
  const data = `${uid}.${expStr}`;
  const expected = await hmacSHA256(secret, data);
  if (!timingSafeEq(b64urlToBytes(expected), b64urlToBytes(sig))) return null;
  const exp = parseInt(expStr, 10) || 0;
  if (exp <= Math.floor(Date.now() / 1000)) return null;
  return uid;
}

async function ensureUserTable(db: any) {
  if (!db) return;
  try {
    await db
      .prepare(
        "CREATE TABLE IF NOT EXISTS users (\n        id TEXT PRIMARY KEY,\n        email TEXT,\n        username TEXT,\n        password_hash TEXT,\n        password_salt TEXT,\n        created_at TEXT DEFAULT CURRENT_TIMESTAMP\n      )"
      )
      .run();
  } catch {}
  try {
    await db.prepare("ALTER TABLE users ADD COLUMN password_hash TEXT").run();
  } catch {}
  try {
    await db.prepare("ALTER TABLE users ADD COLUMN password_salt TEXT").run();
  } catch {}
}

// Detect whether users table uses 'email' or legacy 'email1' column
async function detectUsersEmailColumn(db: any): Promise<"email" | "email1"> {
  try {
    await db.prepare("SELECT email FROM users LIMIT 1").first();
    return "email";
  } catch {}
  try {
    await db.prepare("SELECT email1 FROM users LIMIT 1").first();
    return "email1";
  } catch {}
  return "email";
}

async function selectUserByEmailFlexible(db: any, email: string) {
  const col = await detectUsersEmailColumn(db);
  const sql = `SELECT id, ${col} AS email, username, password_hash, password_salt FROM users WHERE ${col} = ? ORDER BY (password_hash IS NOT NULL) DESC LIMIT 1`;
  return await db.prepare(sql).bind(email).first();
}

async function insertUserFlexible(
  db: any,
  id: string,
  email: string,
  username: string | null,
  hashB64: string,
  saltB64: string
) {
  const col = await detectUsersEmailColumn(db);
  const sql =
    col === "email"
      ? "INSERT OR IGNORE INTO users (id, email, username, password_hash, password_salt) VALUES (?,?,?,?,?)"
      : "INSERT OR IGNORE INTO users (id, email1, username, password_hash, password_salt) VALUES (?,?,?,?,?)";
  await db.prepare(sql).bind(id, email, username, hashB64, saltB64).run();
}

async function ensureProfileTable(db: any) {
  if (!db) return;
  try {
    await db
      .prepare(
        "CREATE TABLE IF NOT EXISTS user_face_profile (\n        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,\n        shape TEXT,\n        skinTone TEXT,\n        undertone TEXT,\n        eyeShape TEXT,\n        notes TEXT,\n        updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP\n      )"
      )
      .run();
  } catch {}
  try {
    await db
      .prepare("ALTER TABLE user_face_profile ADD COLUMN eyeShape TEXT")
      .run();
  } catch {}
  try {
    await db
      .prepare("ALTER TABLE user_face_profile ADD COLUMN notes TEXT")
      .run();
  } catch {}
  try {
    await db
      .prepare(
        "ALTER TABLE user_face_profile ADD COLUMN updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP"
      )
      .run();
  } catch {}
}

app.get("/api/health", (c) => {
  const env = c.env as any;
  const d1 = {
    DB: Boolean(env?.DB),
    db: Boolean(env?.db),
    MAKIEYEDB: Boolean(env?.MAKIEYEDB),
  };
  const hasAI = Boolean(env?.AI);
  const model = String(env?.LLM_MODEL || "").trim();
  const provider = model.startsWith("openai/")
    ? "openai"
    : model.startsWith("groq/")
      ? "groq"
      : model || "groq";
  const secrets = {
    GROQ_API_KEY: Boolean(env?.GROQ_API_KEY),
    OPENAI_API_KEY: Boolean(env?.OPENAI_API_KEY),
    ELEVENLABS_API_KEY: Boolean(env?.ELEVENLABS_API_KEY),
  };
  // Try to parse session
  const sid = getCookie(c, "makieye_session") || null;
  return c.json({
    ok: true,
    env: "worker",
    bindings: { d1, AI: hasAI },
    provider,
    secrets,
    sessionCookie: Boolean(sid),
  });
});

// Login status alias
app.get("/api/login/status", async (c) => {
  const secret = getSecret(c);
  const raw = getCookie(c, "makieye_session") || null;
  const uid = await verifySession(secret, raw);
  return c.json({ status: Boolean(uid), userId: uid || null });
});

// Session: verify signed cookie
app.get("/api/session/me", async (c) => {
  const secret = getSecret(c);
  const raw = getCookie(c, "makieye_session") || null;
  const uid = await verifySession(secret, raw);
  return c.json({ userId: uid });
});

// Signup with password (email-only)
const SignupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).max(128),
});
app.post("/api/session/signup", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as unknown;
  const parsed = SignupSchema.safeParse(body);
  if (!parsed.success)
    return c.json(
      { error: "invalid_body", issues: parsed.error.flatten() },
      400
    );
  const rid = crypto.randomUUID();
  try {
    c.header("X-Request-ID", rid);
  } catch {}
  const hasDB = Boolean(
    (c.env as any)?.DB || (c.env as any)?.db || (c.env as any)?.MAKIEYEDB
  );
  try {
    console.log("[signup:start]", {
      rid,
      hasDB,
      email: maskEmail(parsed.data.email),
    });
  } catch {}
  const db =
    (c.env as any)?.DB || (c.env as any)?.db || (c.env as any)?.MAKIEYEDB;
  if (!db) return c.json({ error: "no_db" }, 500);
  await ensureUserTable(db);
  await ensureProfileTable(db);
  const id = crypto.randomUUID();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(parsed.data.password, salt);
  const uname = parsed.data.email.split("@")[0] || null;
  await insertUserFlexible(
    db,
    id,
    parsed.data.email,
    uname,
    b64url(hash),
    b64url(salt.buffer)
  );
  await db
    .prepare("INSERT OR IGNORE INTO user_face_profile (user_id) VALUES (?)")
    .bind(id)
    .run();
  try {
    console.log("[signup:stored]", { rid, mode: "db", userId: id });
  } catch {}
  const secret = getSecret(c);
  const data = signSession(id);
  const cookie = await withSignature(secret, data.value);
  const isHttps = (() => {
    try {
      return new URL(c.req.url).protocol === "https:";
    } catch {
      return true;
    }
  })();
  setCookie(c, "makieye_session", cookie, {
    httpOnly: true,
    path: "/",
    sameSite: "Lax",
    secure: isHttps,
    maxAge: 60 * 60 * 24 * 30,
  });
  try {
    console.log("[signup:success]", { rid, userId: id, stored: "db" });
  } catch {}
  return c.json({ userId: id, stored: "db" });
});

// Login with password (email-only)
const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).max(128),
});
app.post("/api/session/login", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as unknown;
  const parsed = LoginSchema.safeParse(body);
  if (!parsed.success)
    return c.json(
      { error: "invalid_body", issues: parsed.error.flatten() },
      400
    );
  const rid = crypto.randomUUID();
  try {
    c.header("X-Request-ID", rid);
  } catch {}
  const hasDB = Boolean(
    (c.env as any)?.DB || (c.env as any)?.db || (c.env as any)?.MAKIEYEDB
  );
  try {
    console.log("[login:start]", {
      rid,
      hasDB,
      email: maskEmail(parsed.data.email),
    });
  } catch {}
  const db =
    (c.env as any)?.DB || (c.env as any)?.db || (c.env as any)?.MAKIEYEDB;
  await ensureUserTable(db);
  if (!db) return c.json({ error: "no_db" }, 500);
  const row = await selectUserByEmailFlexible(db, parsed.data.email);
  if (!row) {
    try {
      console.warn("[login:user_not_found]", {
        rid,
        email: maskEmail(parsed.data.email),
      });
    } catch {}
    return c.json({ error: "invalid_credentials" }, 401);
  }
  if (!row?.password_hash || !row?.password_salt) {
    // POC migration path: if legacy user exists without password set, set it now.
    try {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const hash = await pbkdf2(parsed.data.password, salt);
      await db
        .prepare(
          "UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?"
        )
        .bind(b64url(hash), b64url(salt.buffer), String(row.id))
        .run();
      try {
        console.log("[login:migrated_legacy]", { rid, userId: String(row.id) });
      } catch {}
      const secret = getSecret(c);
      const data = signSession(String(row.id));
      const cookie = await withSignature(secret, data.value);
      const isHttps = (() => {
        try {
          return new URL(c.req.url).protocol === "https:";
        } catch {
          return true;
        }
      })();
      setCookie(c, "makieye_session", cookie, {
        httpOnly: true,
        path: "/",
        sameSite: "Lax",
        secure: isHttps,
        maxAge: 60 * 60 * 24 * 30,
      });
      return c.json({ userId: String(row.id) });
    } catch {
      try {
        console.warn("[login:migrate_failed]", {
          rid,
          email: maskEmail(parsed.data.email),
        });
      } catch {}
      return c.json({ error: "invalid_credentials" }, 401);
    }
  }
  const saltBytes = b64urlToBytes(String(row.password_salt));
  const hash = await pbkdf2(parsed.data.password, saltBytes);
  const ok = timingSafeEq(
    new Uint8Array(hash),
    b64urlToBytes(String(row.password_hash))
  );
  if (!ok) return c.json({ error: "invalid_credentials" }, 401);
  const secret = getSecret(c);
  const data = signSession(String(row.id));
  const cookie = await withSignature(secret, data.value);
  const isHttps = (() => {
    try {
      return new URL(c.req.url).protocol === "https:";
    } catch {
      return true;
    }
  })();
  setCookie(c, "makieye_session", cookie, {
    httpOnly: true,
    path: "/",
    sameSite: "Lax",
    secure: isHttps,
    maxAge: 60 * 60 * 24 * 30,
  });
  try {
    console.log("[login:success]", { rid, userId: String(row.id) });
  } catch {}
  return c.json({ userId: String(row.id) });
});

app.post("/api/session/logout", (c) => {
  deleteCookie(c, "makieye_session", { path: "/" });
  return c.json({ ok: true });
});

// Profiles
app.get("/api/profile/:id", async (c) => {
  const id = c.req.param("id");
  const db =
    (c.env as any)?.DB || (c.env as any)?.db || (c.env as any)?.MAKIEYEDB;
  if (db) {
    await ensureProfileTable(db);
    const row = await db
      .prepare(
        "SELECT user_id AS id, shape, skinTone, undertone, eyeShape, notes, updatedAt FROM user_face_profile WHERE user_id = ?"
      )
      .bind(id)
      .first();
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json(row);
  }
  const item = g.__MAKIEYE_DB!.profiles.get(id);
  if (!item) return c.json({ error: "not_found" }, 404);
  return c.json(item);
});

app.post("/api/profile", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as unknown;
  const parsed = FaceProfileSchema.safeParse(body);
  if (!parsed.success)
    return c.json(
      { error: "invalid_body", issues: parsed.error.flatten() },
      400
    );
  const id = parsed.data.id || crypto.randomUUID();
  const db =
    (c.env as any)?.DB || (c.env as any)?.db || (c.env as any)?.MAKIEYEDB;
  if (db) {
    await ensureProfileTable(db);
    await db
      .prepare("INSERT OR IGNORE INTO users (id) VALUES (?)")
      .bind(id)
      .run();
    await db
      .prepare(
        "INSERT INTO user_face_profile (user_id, shape, skinTone, undertone, eyeShape, notes, updatedAt) VALUES (?,?,?,?,?,?,CURRENT_TIMESTAMP)\n         ON CONFLICT(user_id) DO UPDATE SET shape=excluded.shape, skinTone=excluded.skinTone, undertone=excluded.undertone, eyeShape=excluded.eyeShape, notes=excluded.notes, updatedAt=CURRENT_TIMESTAMP"
      )
      .bind(
        id,
        parsed.data.shape ?? null,
        parsed.data.skinTone ?? null,
        parsed.data.undertone ?? null,
        parsed.data.eyeShape ?? null,
        parsed.data.notes ?? null
      )
      .run();
    const row = await db
      .prepare(
        "SELECT user_id AS id, shape, skinTone, undertone, eyeShape, notes, updatedAt FROM user_face_profile WHERE user_id = ?"
      )
      .bind(id)
      .first();
    return c.json(row, 201);
  }
  const now = new Date().toISOString();
  const obj: FaceProfile = { ...parsed.data, id, updatedAt: now };
  g.__MAKIEYE_DB!.profiles.set(id, obj);
  return c.json(obj, 201);
});

app.put("/api/profile/:id", async (c) => {
  const id = c.req.param("id");
  const unsafe = (await c.req.json().catch(() => ({}))) as unknown;
  const incoming = (
    typeof unsafe === "object" && unsafe !== null ? unsafe : {}
  ) as Record<string, unknown>;
  const db =
    (c.env as any)?.DB || (c.env as any)?.db || (c.env as any)?.MAKIEYEDB;
  if (db) {
    await ensureProfileTable(db);
    const existing = await db
      .prepare(
        "SELECT user_id AS id, shape, skinTone, undertone, eyeShape, notes, updatedAt FROM user_face_profile WHERE user_id = ?"
      )
      .bind(id)
      .first();
    const base = (existing || { id }) as Record<string, unknown>;
    const merged = { ...base, ...incoming, id } as FaceProfile;
    const parsed = FaceProfileSchema.safeParse(merged);
    if (!parsed.success)
      return c.json(
        { error: "invalid_body", issues: parsed.error.flatten() },
        400
      );
    await db
      .prepare("INSERT OR IGNORE INTO users (id) VALUES (?)")
      .bind(id)
      .run();
    await db
      .prepare(
        "INSERT INTO user_face_profile (user_id, shape, skinTone, undertone, eyeShape, notes, updatedAt) VALUES (?,?,?,?,?,?,CURRENT_TIMESTAMP)\n         ON CONFLICT(user_id) DO UPDATE SET shape=excluded.shape, skinTone=excluded.skinTone, undertone=excluded.undertone, eyeShape=excluded.eyeShape, notes=excluded.notes, updatedAt=CURRENT_TIMESTAMP"
      )
      .bind(
        id,
        parsed.data.shape ?? null,
        parsed.data.skinTone ?? null,
        parsed.data.undertone ?? null,
        parsed.data.eyeShape ?? null,
        parsed.data.notes ?? null
      )
      .run();
    const row = await db
      .prepare(
        "SELECT user_id AS id, shape, skinTone, undertone, eyeShape, notes, updatedAt FROM user_face_profile WHERE user_id = ?"
      )
      .bind(id)
      .first();
    return c.json(row);
  }
  const current = (g.__MAKIEYE_DB!.profiles.get(id) || { id }) as Record<
    string,
    unknown
  >;
  const body = {
    ...current,
    ...incoming,
    id,
    updatedAt: new Date().toISOString(),
  } as FaceProfile;
  const parsed = FaceProfileSchema.safeParse(body);
  if (!parsed.success)
    return c.json(
      { error: "invalid_body", issues: parsed.error.flatten() },
      400
    );
  g.__MAKIEYE_DB!.profiles.set(id, parsed.data);
  return c.json(parsed.data);
});

// Steps log
const StepsSchema = z.object({
  sessionId: z.string(),
  step: z.string(),
  detail: z.string().optional(),
});
app.post("/api/steps", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as unknown;
  const parsed = StepsSchema.safeParse(body);
  if (!parsed.success)
    return c.json(
      { error: "invalid_body", issues: parsed.error.flatten() },
      400
    );
  const db =
    (c.env as any)?.DB || (c.env as any)?.db || (c.env as any)?.MAKIEYEDB;
  if (db) {
    const sid = parsed.data.sessionId;
    await db
      .prepare("INSERT OR IGNORE INTO session (id) VALUES (?)")
      .bind(sid)
      .run();
    await db
      .prepare(
        "INSERT INTO session_step (id, session_id, step, detail) VALUES (?,?,?,?)"
      )
      .bind(
        crypto.randomUUID(),
        sid,
        parsed.data.step,
        parsed.data.detail ?? null
      )
      .run();
    return c.json({ ok: true });
  }
  const arr = g.__MAKIEYE_DB!.steps.get(parsed.data.sessionId) || [];
  arr.push({
    ts: new Date().toISOString(),
    step: parsed.data.step,
    detail: parsed.data.detail,
  });
  g.__MAKIEYE_DB!.steps.set(parsed.data.sessionId, arr);
  return c.json({ ok: true });
});

app.get("/api/steps/:sessionId", async (c) => {
  const sid = c.req.param("sessionId");
  const db =
    (c.env as any)?.DB || (c.env as any)?.db || (c.env as any)?.MAKIEYEDB;
  if (db) {
    const rows = await db
      .prepare(
        "SELECT created_at AS ts, step, detail FROM session_step WHERE session_id = ? ORDER BY created_at DESC LIMIT 50"
      )
      .bind(sid)
      .all();
    return c.json({ items: rows?.results || [] });
  }
  return c.json({ items: g.__MAKIEYE_DB!.steps.get(sid) || [] });
});

// Analysis endpoints
const ShapeInput = z.object({
  points: z.array(z.object({ x: z.number(), y: z.number() })),
  width: z.number(),
  height: z.number(),
});
app.post("/api/analysis/face-shape", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as unknown;
  const parsed = ShapeInput.safeParse(body);
  if (!parsed.success)
    return c.json(
      { error: "invalid_body", issues: parsed.error.flatten() },
      400
    );
  const { shape, metrics } = analyzeFaceShape(
    parsed.data.points,
    parsed.data.width,
    parsed.data.height
  );
  return c.json({ shape, metrics });
});

// Text-to-Speech (TTS) via ElevenLabs (if available)
app.post("/api/tts", async (c) => {
  try {
    const env = c.env as any;
    const key = String(env?.ELEVENLABS_API_KEY || "").trim();
    const body = (await c.req.json().catch(() => ({}))) as any;
    const text: string = String(body?.text || "").trim();
    const voiceId = String(env?.ELEVENLABS_VOICE_ID || "21m00Tcm4TlvDq8ikWAM"); // default sample voice
    if (!text) return c.body(null, 204);
    if (!key) return c.body(null, 204); // no key configured → no audio, but no 500 either

    const r = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/stream?optimize_streaming_latency=0`,
      {
        method: "POST",
        headers: {
          "xi-api-key": key,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text,
          model_id: env?.ELEVENLABS_MODEL_ID || undefined,
          voice_settings: { stability: 0.5, similarity_boost: 0.8 },
        }),
      }
    );
    if (!r.ok || !r.body) {
      return c.json({ error: "tts_failed", status: r.status }, 500);
    }
    return new Response(r.body, { headers: { "Content-Type": "audio/mpeg" } });
  } catch (e) {
    return c.body(null, 204);
  }
});

// Photo endpoints (POC): store latest photo per user in memory
const PhotoSchema = z.object({ image: z.string().min(10) });
app.post("/api/photo", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as unknown;
  const parsed = PhotoSchema.safeParse(body);
  if (!parsed.success)
    return c.json(
      { error: "invalid_body", issues: parsed.error.flatten() },
      400
    );
  const secret = getSecret(c);
  const raw = getCookie(c, "makieye_session") || null;
  const uid = await verifySession(secret, raw);
  const userId = uid || "anonymous";
  const at = new Date().toISOString();
  try {
    if (!g.__MAKIEYE_DB!.photos) g.__MAKIEYE_DB!.photos = new Map();
    g.__MAKIEYE_DB!.photos!.set(userId, { image: parsed.data.image, at });
  } catch {}
  return c.json({ ok: true, userId, at });
});

app.get("/api/photo/taked", async (c) => {
  const secret = getSecret(c);
  const raw = getCookie(c, "makieye_session") || null;
  const uid = await verifySession(secret, raw);
  const userId = uid || "anonymous";
  const entry = g.__MAKIEYE_DB!.photos?.get(userId) || null;
  if (!entry) return c.json({ photo: null }, 404);
  return c.json({ photo: entry.image, at: entry.at, userId });
});

export default app;
