import { describe, expect, it } from "vitest";
import { assertSameOrigin, jsonBody } from "../src/lib/http";

function mutation(headers: Record<string, string> = {}, url = "http://localhost:3100/api/auth/login") {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
  });
}

describe("mutation origin validation", () => {
  it.each(["127.0.0.1:3100", "localhost:3100", "[::1]:3100"])(
    "accepts the browser origin for Host %s despite Next.js URL normalization",
    host => {
      expect(() => assertSameOrigin(mutation({
        host, origin: `http://${host}`, "sec-fetch-site": "same-origin",
      }))).not.toThrow();
    },
  );

  it.each<Record<string, string>>([
    { origin: "https://untrusted.invalid" },
    { origin: "http://127.0.0.1:3200" },
    { origin: "https://127.0.0.1:3100" },
    { origin: "http://localhost:3100" },
    { origin: "null" },
    { origin: "http://127.0.0.1:3100", "sec-fetch-site": "cross-site" },
    { "sec-fetch-site": "cross-site" },
  ])("rejects mismatched or cross-site origins: %j", headers => {
    expect(() => assertSameOrigin(mutation({ host: "127.0.0.1:3100", ...headers }))).toThrow(
      expect.objectContaining({ status: 403 }),
    );
  });

  it("uses the URL origin when Host is absent", () => {
    expect(() => assertSameOrigin(mutation({ origin: "http://localhost:3100" }))).not.toThrow();
    expect(() => assertSameOrigin(mutation({ origin: "https://untrusted.invalid" }))).toThrow();
  });

  it("accepts HTTPS and API requests without Origin while requiring JSON", () => {
    expect(() => assertSameOrigin(mutation({ host: "atlas.example", origin: "https://atlas.example" }, "https://internal.example/api/auth/login"))).not.toThrow();
    expect(() => assertSameOrigin(mutation())).not.toThrow();
    expect(() => assertSameOrigin(mutation({ "content-type": "text/plain" }))).toThrow(
      expect.objectContaining({ status: 415 }),
    );
  });
});

describe("bounded JSON request bodies", () => {
  it("accepts JSON without Content-Length", async () => {
    await expect(jsonBody(new Request("http://localhost/api", { method: "POST", body: '{"ok":true}' }))).resolves.toEqual({ ok: true });
  });
  it("enforces the actual byte limit even without Content-Length", async () => {
    await expect(jsonBody(new Request("http://localhost/api", { method: "POST", body: JSON.stringify({ text: "پ".repeat(20) }) }), 30)).rejects.toMatchObject({ status: 413 });
  });
  it("rejects malformed JSON and declared oversized bodies", async () => {
    await expect(jsonBody(new Request("http://localhost/api", { method: "POST", body: "{" }))).rejects.toMatchObject({ status: 400 });
    await expect(jsonBody(new Request("http://localhost/api", { method: "POST", headers: { "content-length": "100" }, body: "{}" }), 20)).rejects.toMatchObject({ status: 413 });
  });
});
