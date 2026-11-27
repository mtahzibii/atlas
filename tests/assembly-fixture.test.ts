import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { APIRequestContext } from "@playwright/test";
import { assemblyFixture } from "./e2e/assembly-fixture";
import { bomSchema, partSchema } from "../src/modules/catalog/schemas";

describe("shared M5 fixture respects catalog prerequisites", () => {
  for (const useExisting of [false, true]) it(`registers catalog alternatives before publishing LOM (${useExisting ? "existing tested model" : "new model"})`, async () => {
    const existing = useExisting ? { id: randomUUID(), categoryId: randomUUID() } : undefined;
    const models = new Map<string, { categoryId: string }>(existing ? [[existing.id, existing]] : []);
    const alternatives = new Set<string>(), units = [{ id: randomUUID(), identifier: "HB-QA-05-00001" }, { id: randomUUID(), identifier: "HB-QA-05-00002" }];
    const pair = (a: string, b: string) => [a, b].sort().join(":");
    const response = (status: number, body: unknown) => ({ status: () => status, text: async () => JSON.stringify(body), json: async () => body });
    const request = {
      async post(path: string, { data }: { data: unknown }) {
        if (path === "/api/catalog/parts") {
          const input = partSchema.parse(data), id = randomUUID();
          for (const other of input.alternativeIds) {
            expect(models.get(other)?.categoryId).toBe(input.categoryId);
            alternatives.add(pair(id, other));
          }
          models.set(id, input); return response(201, { ...input, id });
        }
        if (path === "/api/catalog/boms") {
          const input = bomSchema.parse(data);
          for (const row of input.rows) for (const other of row.alternativeIds) {
            // The real catalog API rejects a LOM alternative with no prior catalog relationship.
            if (!row.partModelId || !alternatives.has(pair(row.partModelId, other))) return response(400, { error: "ابتدا جایگزین مجاز را در کاتالوگ قطعه تعریف کنید." });
          }
          return response(201, { ...input, id: randomUUID() });
        }
        if (path === "/api/catalog/categories" || path === "/api/catalog/products") return response(201, { ...(data as object), id: randomUUID() });
        if (path === "/api/production/preview") return response(200, { units, hasGap: false });
        if (path === "/api/production/orders") return response(201, { id: "order" });
        throw new Error(`Unexpected fixture write: ${path}`);
      },
      async get(path: string) {
        if (path === "/api/production/options") return response(200, { purposes: [{ id: randomUUID(), code: "PREPRODUCTION" }] });
        if (path === "/api/production/orders/order") return response(200, { units });
        throw new Error(`Unexpected fixture read: ${path}`);
      },
    } as unknown as APIRequestContext;
    const fixture = await assemblyFixture(request, existing);
    expect(fixture.bom.rows[0].alternativeIds).toEqual([fixture.alternate.id]);
    expect(fixture.units).toHaveLength(2);
    if (existing) expect(fixture.part.id).toBe(existing.id);
  });
});
