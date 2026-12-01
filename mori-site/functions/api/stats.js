export async function onRequest(context) {
  const { request, env } = context;
  const db = env.DB;
  if (request.method === 'POST') {
    await db.prepare(
      "INSERT INTO stats(key, value) VALUES('pv', 1) ON CONFLICT(key) DO UPDATE SET value = value + 1"
    ).run();
  }
  const row = await db.prepare("SELECT value FROM stats WHERE key = 'pv'").first();
  return Response.json({ pv: row ? row.value : 0 });
}
