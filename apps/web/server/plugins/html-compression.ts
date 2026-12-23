import { promisify } from 'node:util'
import { brotliCompress, constants, gzip } from 'node:zlib'

const compressBr = promisify(brotliCompress)
const compressGzip = promisify(gzip)

function encoding(header: string) {
  const weights = new Map<string, number>()
  for (const entry of header.toLowerCase().split(',')) {
    const [name, parameter] = entry.trim().split(/\s*;\s*/)
    const q = parameter === undefined ? 1 : Number(parameter.replace(/^q\s*=\s*/, ''))
    if (name) weights.set(name, q >= 0 && q <= 1 ? q : 0)
  }
  const weight = (name: string) => weights.get(name) ?? weights.get('*') ?? 0
  const br = weight('br'),
    gz = weight('gzip')
  if (!Math.max(br, gz) || (weights.get('identity') ?? 0) > Math.max(br, gz)) return
  return br >= gz ? 'br' : 'gzip'
}

export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('render:response', async (response, { event }) => {
    const headers = response.headers
    if (
      event.method !== 'GET' ||
      (response.statusCode ?? 200) !== 200 ||
      !headers ||
      !String(headers['content-type']).startsWith('text/html') ||
      typeof response.body !== 'string' ||
      response.body.length < 1024 ||
      headers['content-encoding'] ||
      getResponseHeader(event, 'content-encoding')
    )
      return

    // Never compress session-bearing HTML (including the hydration payload).
    if (
      getRequestHeader(event, 'authorization') ||
      /(?:^|;\s*)(?:__Host-czx_session|czx_session)=/.test(getRequestHeader(event, 'cookie') || '') ||
      headers['set-cookie'] ||
      getResponseHeader(event, 'set-cookie')
    )
      return

    const vary = String(headers.vary || getResponseHeader(event, 'vary') || '')
    if (vary !== '*' && !/\baccept-encoding\b/i.test(vary))
      headers.vary = vary ? vary + ', Accept-Encoding' : 'Accept-Encoding'

    const codec = encoding(getRequestHeader(event, 'accept-encoding') || '')
    if (!codec) return
    const input = Buffer.from(response.body)
    const compressed =
      codec === 'br'
        ? await compressBr(input, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } })
        : await compressGzip(input, { level: 5 })
    if (compressed.length >= input.length) return
    response.body = compressed
    headers['content-encoding'] = codec
    headers['content-length'] = String(compressed.length)
  })
})
