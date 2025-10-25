import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { z } from 'zod/v3';
import { FaceProfileSchema, type FaceProfile } from './types';
import { analyzeFaceShape } from '../components/makeupComps/faceAnalysis';

// Simple in-memory store for POC (resets on deploy)
// In production, migrate to Durable Object/D1/KV.
const g = globalThis as unknown as {
  __MAKIEYE_DB?: {
    profiles: Map<string, FaceProfile>;
    steps: Map<string, Array<{ ts: string; step: string; detail?: string }>>;
  };
};
if (!g.__MAKIEYE_DB) {
  g.__MAKIEYE_DB = { profiles: new Map(), steps: new Map() };
}

const app = new Hono();

app.get('/api/health', (c) => {
  const env = c.env as any;
  const d1 = {
    DB: Boolean(env?.DB),
    db: Boolean(env?.db),
    MAKIEYEDB: Boolean(env?.MAKIEYEDB),
  };
  const hasAI = Boolean(env?.AI);
  const model = String(env?.LLM_MODEL || '').trim();
  const provider = model.startsWith('openai/') ? 'openai' : model.startsWith('groq/') ? 'groq' : (model || 'groq');
  const secrets = {
    GROQ_API_KEY: Boolean(env?.GROQ_API_KEY),
    OPENAI_API_KEY: Boolean(env?.OPENAI_API_KEY),
    ELEVENLABS_API_KEY: Boolean(env?.ELEVENLABS_API_KEY),
  };
  return c.json({ ok: true, env: 'worker', bindings: { d1, AI: hasAI }, provider, secrets });
});

app.get('/api/session', (c) => {
  const id = getCookie(c, 'makieye_session') || null;
  return c.json({ userId: id });
});

app.post('/api/session/login', async (c) => {
  const b = (await c.req.json().catch(() => ({}))) as any;
  let id = (b?.userId as string) || '';
  if (!id) id = crypto.randomUUID();
  const email = (b?.email as string) || null;
  const username = (b?.username as string) || null;
  const db = (c.env as any)?.DB || (c.env as any)?.db || (c.env as any)?.MAKIEYEDB;
  try {
    if (db) {
      await db.prepare('INSERT OR IGNORE INTO users (id, email, username) VALUES (?,?,?)').bind(id, email, username).run();
      await db.prepare('INSERT OR IGNORE INTO user_face_profile (user_id) VALUES (?)').bind(id).run();
    } else {
      const now = new Date().toISOString();
      const obj: FaceProfile = { id, updatedAt: now } as any;
      g.__MAKIEYE_DB!.profiles.set(id, obj);
    }
  } catch {
    const now = new Date().toISOString();
    const obj: FaceProfile = { id, updatedAt: now } as any;
    g.__MAKIEYE_DB!.profiles.set(id, obj);
  }
  setCookie(c, 'makieye_session', id, { httpOnly: true, path: '/', sameSite: 'Lax', secure: true, maxAge: 60 * 60 * 24 * 30 });
  return c.json({ userId: id });
});

app.post('/api/session/logout', (c) => {
  deleteCookie(c, 'makieye_session', { path: '/' });
  return c.json({ ok: true });
});

// Profiles
app.get('/api/profile/:id', async (c) => {
  const id = c.req.param('id');
  const db = (c.env as any)?.DB || (c.env as any)?.db || (c.env as any)?.MAKIEYEDB;
  if (db) {
    const row = await db
      .prepare('SELECT user_id AS id, shape, skinTone, undertone, eyeShape, notes, updatedAt FROM user_face_profile WHERE user_id = ?')
      .bind(id)
      .first();
    if (!row) return c.json({ error: 'not_found' }, 404);
    return c.json(row);
  }
  const item = g.__MAKIEYE_DB!.profiles.get(id);
  if (!item) return c.json({ error: 'not_found' }, 404);
  return c.json(item);
});

app.post('/api/profile', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as unknown;
  const parsed = FaceProfileSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'invalid_body', issues: parsed.error.flatten() }, 400);
  const id = parsed.data.id || crypto.randomUUID();
  const db = (c.env as any)?.DB || (c.env as any)?.db || (c.env as any)?.MAKIEYEDB;
  if (db) {
    await db.prepare('INSERT OR IGNORE INTO users (id) VALUES (?)').bind(id).run();
    await db
      .prepare(
        'INSERT INTO user_face_profile (user_id, shape, skinTone, undertone, eyeShape, notes, updatedAt) VALUES (?,?,?,?,?,?,CURRENT_TIMESTAMP)\n         ON CONFLICT(user_id) DO UPDATE SET shape=excluded.shape, skinTone=excluded.skinTone, undertone=excluded.undertone, eyeShape=excluded.eyeShape, notes=excluded.notes, updatedAt=CURRENT_TIMESTAMP'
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
      .prepare('SELECT user_id AS id, shape, skinTone, undertone, eyeShape, notes, updatedAt FROM user_face_profile WHERE user_id = ?')
      .bind(id)
      .first();
    return c.json(row, 201);
  }
  const now = new Date().toISOString();
  const obj: FaceProfile = { ...parsed.data, id, updatedAt: now };
  g.__MAKIEYE_DB!.profiles.set(id, obj);
  return c.json(obj, 201);
});

app.put('/api/profile/:id', async (c) => {
  const id = c.req.param('id');
  const unsafe = (await c.req.json().catch(() => ({}))) as unknown;
  const incoming = (typeof unsafe === 'object' && unsafe !== null ? unsafe : {}) as Record<string, unknown>;
  const db = (c.env as any)?.DB || (c.env as any)?.db || (c.env as any)?.MAKIEYEDB;
  if (db) {
    const existing = await db
      .prepare('SELECT user_id AS id, shape, skinTone, undertone, eyeShape, notes, updatedAt FROM user_face_profile WHERE user_id = ?')
      .bind(id)
      .first();
    const base = (existing || { id }) as Record<string, unknown>;
    const merged = { ...base, ...incoming, id } as FaceProfile;
    const parsed = FaceProfileSchema.safeParse(merged);
    if (!parsed.success) return c.json({ error: 'invalid_body', issues: parsed.error.flatten() }, 400);
    await db.prepare('INSERT OR IGNORE INTO users (id) VALUES (?)').bind(id).run();
    await db
      .prepare(
        'INSERT INTO user_face_profile (user_id, shape, skinTone, undertone, eyeShape, notes, updatedAt) VALUES (?,?,?,?,?,?,CURRENT_TIMESTAMP)\n         ON CONFLICT(user_id) DO UPDATE SET shape=excluded.shape, skinTone=excluded.skinTone, undertone=excluded.undertone, eyeShape=excluded.eyeShape, notes=excluded.notes, updatedAt=CURRENT_TIMESTAMP'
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
      .prepare('SELECT user_id AS id, shape, skinTone, undertone, eyeShape, notes, updatedAt FROM user_face_profile WHERE user_id = ?')
      .bind(id)
      .first();
    return c.json(row);
  }
  const current = (g.__MAKIEYE_DB!.profiles.get(id) || { id }) as Record<string, unknown>;
  const body = { ...current, ...incoming, id, updatedAt: new Date().toISOString() } as FaceProfile;
  const parsed = FaceProfileSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'invalid_body', issues: parsed.error.flatten() }, 400);
  g.__MAKIEYE_DB!.profiles.set(id, parsed.data);
  return c.json(parsed.data);
});

// Steps log
const StepsSchema = z.object({ sessionId: z.string(), step: z.string(), detail: z.string().optional() });
app.post('/api/steps', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as unknown;
  const parsed = StepsSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'invalid_body', issues: parsed.error.flatten() }, 400);
  const db = (c.env as any)?.DB || (c.env as any)?.db || (c.env as any)?.MAKIEYEDB;
  if (db) {
    const sid = parsed.data.sessionId;
    await db.prepare('INSERT OR IGNORE INTO session (id) VALUES (?)').bind(sid).run();
    await db
      .prepare('INSERT INTO session_step (id, session_id, step, detail) VALUES (?,?,?,?)')
      .bind(crypto.randomUUID(), sid, parsed.data.step, parsed.data.detail ?? null)
      .run();
    return c.json({ ok: true });
  }
  const arr = g.__MAKIEYE_DB!.steps.get(parsed.data.sessionId) || [];
  arr.push({ ts: new Date().toISOString(), step: parsed.data.step, detail: parsed.data.detail });
  g.__MAKIEYE_DB!.steps.set(parsed.data.sessionId, arr);
  return c.json({ ok: true });
});

app.get('/api/steps/:sessionId', async (c) => {
  const sid = c.req.param('sessionId');
  const db = (c.env as any)?.DB || (c.env as any)?.db || (c.env as any)?.MAKIEYEDB;
  if (db) {
    const rows = await db
      .prepare('SELECT created_at AS ts, step, detail FROM session_step WHERE session_id = ? ORDER BY created_at DESC LIMIT 50')
      .bind(sid)
      .all();
    return c.json({ items: rows?.results || [] });
  }
  return c.json({ items: g.__MAKIEYE_DB!.steps.get(sid) || [] });
});

// Analysis endpoints
const ShapeInput = z.object({ points: z.array(z.object({ x: z.number(), y: z.number() })), width: z.number(), height: z.number() });
app.post('/api/analysis/face-shape', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as unknown;
  const parsed = ShapeInput.safeParse(body);
  if (!parsed.success) return c.json({ error: 'invalid_body', issues: parsed.error.flatten() }, 400);
  const { shape, metrics } = analyzeFaceShape(parsed.data.points, parsed.data.width, parsed.data.height);
  return c.json({ shape, metrics });
});

export default app;
