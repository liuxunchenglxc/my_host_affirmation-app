import { handleRequest } from "./main.ts";

function assertEquals<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

Deno.test("GET / serves the built application", async () => {
  const response = await handleRequest(new Request("http://localhost/"));

  assertEquals(response.status, 200, "status");
  assertEquals(
    response.headers.get("Content-Type"),
    "text/html; charset=utf-8",
    "content type",
  );
  assertEquals(response.headers.get("Cache-Control"), "no-cache", "cache policy");
  assertEquals(
    response.headers.get("X-Content-Type-Options"),
    "nosniff",
    "content security header",
  );

  const html = await response.text();
  assert(html.includes("肯定句漫游"), "built HTML should contain the application title");
});

Deno.test("HEAD / returns headers without a response body", async () => {
  const response = await handleRequest(
    new Request("http://localhost/", { method: "HEAD" }),
  );

  assertEquals(response.status, 200, "status");
  assertEquals(await response.text(), "", "HEAD response body");
  assertEquals(response.headers.get("Cache-Control"), "no-cache", "cache policy");
});

Deno.test("unsupported methods return 405", async () => {
  const response = await handleRequest(
    new Request("http://localhost/", { method: "POST" }),
  );

  assertEquals(response.status, 405, "status");
});

Deno.test("missing files return 404", async () => {
  const response = await handleRequest(
    new Request("http://localhost/this-file-does-not-exist.txt"),
  );

  assertEquals(response.status, 404, "status");
});

Deno.test("extensionless paths fall back to the built application", async () => {
  const response = await handleRequest(
    new Request("http://localhost/a/client/route"),
  );

  assertEquals(response.status, 200, "status");
  assertEquals(
    response.headers.get("Content-Type"),
    "text/html; charset=utf-8",
    "content type",
  );
});
