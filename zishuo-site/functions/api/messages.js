const MAX_NAME = 20;
const MAX_LEN = 200;
const MAX_POSTS = 5;
const WINDOW_MS = 10 * 60 * 1000;

async function ipHash(ip) {
  const data = new TextEncoder().encode(ip + '|zishuo-board-v1');
  const buf = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function onRequest(context) {
  const { request, env } = context;
  const db = env.DB;

  if (request.method === 'GET') {
    const { results } = await db.prepare(
      'SELECT id, name, content, created_at FROM messages ORDER BY id DESC LIMIT 30'
    ).all();
    return Response.json({ messages: results || [] });
  }

  if (request.method === 'POST') {
    let body;
    try { body = await request.json(); } catch { return Response.json({ error: '请求格式不对' }, { status: 400 }); }

    const name = String(body.name || '').trim().slice(0, MAX_NAME) || '匿名访客';
    const content = String(body.content || '').trim();
    if (!content) return Response.json({ error: '留言不能为空' }, { status: 400 });
    if (content.length > MAX_LEN) return Response.json({ error: `最多 ${MAX_LEN} 个字` }, { status: 400 });

    const ip = request.headers.get('CF-Connecting-IP') || '0.0.0.0';
    const hash = await ipHash(ip);
    const since = new Date(Date.now() - WINDOW_MS).toISOString();
    const { c } = await db.prepare(
      'SELECT COUNT(*) AS c FROM messages WHERE ip_hash = ? AND created_at > ?'
    ).bind(hash, since).first();
    if (c >= MAX_POSTS) return Response.json({ error: '发得太快啦，歇一会儿再来' }, { status: 429 });

    await db.prepare(
      'INSERT INTO messages(name, content, ip_hash, created_at) VALUES(?, ?, ?, ?)'
    ).bind(name, content, hash, new Date().toISOString()).run();
    return Response.json({ ok: true });
  }

  return Response.json({ error: '不支持的请求' }, { status: 405 });
}
