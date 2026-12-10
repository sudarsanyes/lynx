const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "content-length",
  "host",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);
const MAX_BODY_BYTES = 4 * 1024 * 1024;

module.exports = async function handler(request, response) {
  const apiOrigin = process.env.LYNX_API_ORIGIN;
  const proxyToken = process.env.LYNX_PROXY_TOKEN;
  if (!apiOrigin || !proxyToken) {
    response.statusCode = 503;
    response.setHeader("content-type", "application/json; charset=utf-8");
    response.end(JSON.stringify({ error: "The SIDE A API proxy is not configured." }));
    return;
  }

  let upstreamUrl;
  try {
    const origin = new URL(apiOrigin);
    if (origin.protocol !== "https:" || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) {
      throw new Error("Expected an HTTPS origin without a path.");
    }
    const path = request.url || "/api/health";
    if (!path.startsWith("/api/")) throw new Error("Unexpected API route.");
    upstreamUrl = new URL(path, origin.origin);
  } catch {
    response.statusCode = 503;
    response.setHeader("content-type", "application/json; charset=utf-8");
    response.end(JSON.stringify({ error: "The SIDE A API origin must be a valid HTTPS origin." }));
    return;
  }

  const chunks = [];
  let bodySize = 0;
  try {
    for await (const chunk of request) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bodySize += buffer.length;
      if (bodySize > MAX_BODY_BYTES) {
        response.statusCode = 413;
        response.end("Request body is too large.");
        return;
      }
      chunks.push(buffer);
    }
  } catch {
    response.statusCode = 400;
    response.end("Could not read the request body.");
    return;
  }

  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (HOP_BY_HOP_HEADERS.has(name.toLowerCase()) || name.toLowerCase() === "x-lynx-proxy-token") continue;
    if (typeof value === "string") headers.set(name, value);
    else if (Array.isArray(value)) headers.set(name, value.join(", "));
  }
  headers.set("x-lynx-proxy-token", proxyToken);

  try {
    const method = request.method || "GET";
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const upstream = await fetch(upstreamUrl, {
      method,
      headers,
      ...(body && method !== "GET" && method !== "HEAD" ? { body } : {}),
      redirect: "manual",
      signal: AbortSignal.timeout(30_000),
    });

    response.statusCode = upstream.status;
    for (const [name, value] of upstream.headers) {
      if (!HOP_BY_HOP_HEADERS.has(name.toLowerCase())) response.setHeader(name, value);
    }
    response.end(Buffer.from(await upstream.arrayBuffer()));
  } catch {
    response.statusCode = 502;
    response.setHeader("content-type", "application/json; charset=utf-8");
    response.end(JSON.stringify({ error: "The SIDE A API could not be reached." }));
  }
};
