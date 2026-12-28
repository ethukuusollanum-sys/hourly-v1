// Vercel serverless health endpoint. Intentionally dependency-free:
// it proves the deployment is serving, without leaking config or
// touching Supabase (a DB ping here would burn quota and could turn
// a Supabase outage into a misleading "app down" signal).
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD')
    return res.status(405).json({ status: 'method_not_allowed' })
  }
  return res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() })
}
