import { isIP } from 'node:net'

const normalize = (value) => String(value || '').trim().replace(/^::ffff:/, '')
const trusted = new Set((process.env.MATE_TRUSTED_PROXIES || '127.0.0.1,::1').split(',').map(normalize))
export const clientIp = (req) => {
  const peer = normalize(req.socket.remoteAddress)
  if (!trusted.has(peer)) return peer || 'unknown'
  const chain = String(req.headers['x-forwarded-for'] || '').split(',').map(normalize)
  if (chain.length > 16 || chain.some((ip) => !isIP(ip))) return peer
  for (let i = chain.length - 1; i >= 0; i--) if (!trusted.has(chain[i])) return chain[i]
  return peer
}
