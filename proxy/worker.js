/* 33&Me vision proxy — a tiny Cloudflare Worker that identifies an album from a
   photo of its cover. It keeps your Anthropic API key server-side (set as the
   ANTHROPIC_API_KEY secret) so it is never shipped in the app. The app POSTs
   { image: <base64>, mediaType: "image/jpeg" } and gets back
   { artist, album, year, label, confidence }.

   Deploy: see proxy/README.md. */

const ALLOWED = [
  "https://anupmasud.github.io", // GitHub Pages (web app)
  "capacitor://localhost",       // iOS app (Capacitor)
  "ionic://localhost",
  "http://localhost:8000",       // local dev
];

function corsHeaders(origin) {
  const allow = ALLOWED.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin || "")
    ? origin
    : ALLOWED[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

function json(obj, status, origin) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", ...corsHeaders(origin) },
  });
}

const SYSTEM = `You identify a music album from a photo of its cover (usually a vinyl record sleeve).
Respond with ONLY a JSON object — no prose, no markdown, no code fences — with exactly these keys:
{"artist": string|null, "album": string|null, "year": number|null, "label": string|null, "confidence": "high"|"medium"|"low"}
"year" is the original release year. If you are not reasonably sure what the album is, set artist and album to null and confidence to "low". Never invent a title you cannot read or recognize.`;

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders(origin) });
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, origin);
    if (!env.ANTHROPIC_API_KEY) return json({ error: "server_not_configured" }, 500, origin);

    let body;
    try { body = await request.json(); } catch { return json({ error: "bad_json" }, 400, origin); }
    const image = body && body.image;
    const mediaType = (body && body.mediaType) || "image/jpeg";
    if (!image || typeof image !== "string") return json({ error: "no_image" }, 400, origin);

    const model = env.MODEL || "claude-opus-5-5"; // override with a [vars] MODEL in wrangler.toml
    const anthropicReq = {
      model,
      max_tokens: 400,
      output_config: { effort: "low" }, // a quick identification, keep it cheap
      system: SYSTEM,
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: image } },
          { type: "text", text: "Identify this album. JSON only." },
        ],
      }],
    };

    let resp;
    try {
      resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": env.ANTHROPIC_API_KEY,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify(anthropicReq),
      });
    } catch { return json({ error: "upstream_unreachable" }, 502, origin); }

    if (!resp.ok) {
      const detail = (await resp.text().catch(() => "")).slice(0, 300);
      return json({ error: "anthropic_" + resp.status, detail }, 502, origin);
    }

    const data = await resp.json().catch(() => null);
    const textBlock = data && Array.isArray(data.content) && data.content.find((b) => b.type === "text");
    if (!textBlock) return json({ error: "no_text" }, 502, origin);

    let txt = textBlock.text.trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
    let parsed;
    try { parsed = JSON.parse(txt); } catch { return json({ error: "unparseable", raw: txt.slice(0, 200) }, 502, origin); }

    return json({
      artist: parsed.artist || null,
      album: parsed.album || null,
      year: parsed.year || null,
      label: parsed.label || null,
      confidence: parsed.confidence || "low",
    }, 200, origin);
  },
};
