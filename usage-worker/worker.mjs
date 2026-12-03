const eventNames = new Set(['open', 'first_movement', 'return'])
const reportDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
})

async function readEvent(request) {
  const reader = request.body?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder()
  let size = 0
  let value = ''
  try {
    for (;;) {
      const { done, value: chunk } = await reader.read()
      if (done) return value + decoder.decode()
      size += chunk.length
      if (size > 14) {
        await reader.cancel()
        return ''
      }
      value += decoder.decode(chunk, { stream: true })
    }
  } finally { reader.releaseLock() }
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/events') return new Response(null, { status: 404 })
    if (request.headers.get('Origin') !== env.APP_ORIGIN) return new Response(null, { status: 403 })
    const headers = { 'Access-Control-Allow-Origin': env.APP_ORIGIN, Vary: 'Origin', 'Cache-Control': 'no-store' }
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST' } })
    if (request.headers.get('Content-Type')?.split(';')[0] !== 'text/plain') {
      return new Response(null, { status: 415, headers })
    }

    try {
      const event = await readEvent(request)
      if (!eventNames.has(event)) return new Response(null, { status: 400, headers })
      await env.DB.prepare(
        'INSERT INTO daily_usage (day, event, total) VALUES (?, ?, 1) ' +
        'ON CONFLICT(day, event) DO UPDATE SET total = total + 1',
      ).bind(reportDay.format(new Date()), event).run()
      return new Response(null, { status: 204, headers })
    } catch { return new Response(null, { status: 503, headers }) }
  },
}
