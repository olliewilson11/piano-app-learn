// Optional Cloudflare Pages Function. Private pilots only. Never ship credentials in static files.
const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
export async function onRequestPost({ request, env }) {
  if (!env.PREMIUM_INVITE || !env.OPENAI_API_KEY) return reply({ error: 'Unavailable' }, 503);
  if (request.headers.get('Authorization') !== 'Bearer ' + env.PREMIUM_INVITE)
    return reply({ error: 'Access required' }, 403);
  if (request.headers.get('Origin') !== new URL(request.url).origin) return reply({}, 403);
  if (Number(request.headers.get('Content-Length')) > 32000) return reply({}, 413);
  const data = await request.json().catch(() => null);
  if (data?.check === true) return reply({ active: true });
  const bars = data?.bars;
  if (
    !Array.isArray(bars) ||
    !bars.length ||
    bars.length > 256 ||
    bars.some(
      (b) => !Array.isArray(b) || b.length !== 5 || b.some((n) => !Number.isInteger(n) || n < 0 || n > 512),
    )
  )
    return reply({}, 400);
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['span', 'sections'],
    properties: {
      span: { type: 'integer', enum: [2, 3, 4] },
      sections: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['cue', 'pattern', 'simplify'],
          properties: {
            cue: { type: 'string' },
            pattern: { type: 'string', enum: ['octaves', 'flow'] },
            simplify: { type: 'string', enum: ['sparse', 'regular'] },
          },
        },
      },
    },
  };
  try {
    const result = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.OPENAI_API_KEY },
      body: JSON.stringify({
        model: env.COACH_MODEL || 'gpt-4.1-mini',
        store: false,
        max_output_tokens: 6500,
        instructions:
          'Coach a piano student. Input is one array per written bar [attack count, max simultaneous pitches, maximum melodic jump in semitones, bass attacks, sixteenths in bar]. Choose a fixed group length span of 2-4 bars. Give exactly one section per consecutive group including the last partial group. Each cue is a different practical instruction under 110 characters based on that group. No invented pitches. For a challenging arrangement choose octaves for spacious bars or flow for busy ones. For a simplified melody choose sparse for busy bars, regular otherwise.',
        input: JSON.stringify(bars),
        text: { format: { type: 'json_schema', name: 'study', strict: true, schema } },
      }),
      signal: AbortSignal.timeout(45000),
    });
    if (!result.ok) throw Error();
    const response = await result.json();
    const { span, sections } = JSON.parse(
      response.output.flatMap((o) => o.content || []).find((c) => c.type === 'output_text').text,
    );
    if (![2, 3, 4].includes(span) || sections.length !== Math.ceil(bars.length / span)) throw Error();
    const cues = [],
      patterns = [],
      simple = [];
    for (let i = 0; i < bars.length; i++) {
      const part = sections[Math.floor(i / span)];
      if (typeof part.cue !== 'string' || !part.cue.trim()) throw Error();
      cues.push(part.cue.slice(0, 130));
      patterns.push(part.pattern === 'octaves' ? 'octaves' : 'flow');
      simple.push(part.simplify === 'sparse' ? 6 : 4);
    }
    return reply({ span, cues, patterns, simple });
  } catch {
    return reply({ error: 'Unable to generate a plan' }, 502);
  }
}
