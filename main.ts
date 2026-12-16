const port = Number(Deno.env.get("PORT") ?? "8680");
const root = new URL("./dist/", import.meta.url);
const mimeTypes: Record<string, string> = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  txt: "text/plain; charset=utf-8",
};

export async function handleRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return new Response("Bad Request", { status: 400 });
  }
  if (pathname.includes("\\") || pathname.split("/").some((part) => part === "..")) {
    return new Response("Forbidden", { status: 403 });
  }

  let relative = pathname.replace(/^\/+/, "");
  if (!relative || relative.endsWith("/")) relative += "index.html";
  const fileUrl = new URL(relative, root);
  if (!fileUrl.href.startsWith(root.href)) return new Response("Forbidden", { status: 403 });

  try {
    const file = await Deno.readFile(fileUrl);
    const extension = fileUrl.pathname.split(".").pop()?.toLowerCase() ?? "";
    const isHtml = extension === "html";
    const isFingerprinted = /-[A-Z0-9]{8}\.(?:js|css)$/.test(fileUrl.pathname);
    return new Response(request.method === "HEAD" ? null : file, {
      headers: {
        "Content-Type": mimeTypes[extension] ?? "application/octet-stream",
        "Cache-Control": isHtml ? "no-cache" : isFingerprinted ? "public, max-age=31536000, immutable" : "public, max-age=300",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "strict-origin-when-cross-origin",
      },
    });
  } catch {
    if (relative === "index.html") {
      return new Response("请先运行 deno task build", { status: 503 });
    }
    if (!relative.includes(".")) {
      try {
        const html = await Deno.readFile(new URL("index.html", root));
        return new Response(request.method === "HEAD" ? null : html, {
          headers: {
            "Content-Type": mimeTypes.html,
            "Cache-Control": "no-cache",
            "X-Content-Type-Options": "nosniff",
          },
        });
      } catch {
        return new Response("请先运行 deno task build", { status: 503 });
      }
    }
    return new Response("Not Found", { status: 404 });
  }
}

if (import.meta.main) {
  Deno.serve({ hostname: "0.0.0.0", port }, handleRequest);
  console.log(`Affirmation app listening on http://0.0.0.0:${port}`);
}
