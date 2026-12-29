// Only signed-in users may spend your Gemini quota or fetch URLs.
export async function requireUser(req) {
  const idToken = req.headers.get('authorization')?.slice(7);
  const { apiKey } = JSON.parse(process.env.NEXT_PUBLIC_FIREBASE_CONFIG);
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken }) });
  if (!r.ok) throw new Error('Please sign in again.');
}
export const fail = e => Response.json({ error: e.message }, { status: 400 });
