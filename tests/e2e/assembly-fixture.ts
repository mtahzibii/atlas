import { randomUUID } from "node:crypto";
import { expect, type APIRequestContext } from "@playwright/test";
export async function login(request: APIRequestContext, username = process.env.SEED_ADMIN_USERNAME!, password = process.env.SEED_ADMIN_PASSWORD!) { const r = await request.post("/api/auth/login", { data: { username, password } }); expect(r.status(), await r.text()).toBe(200); }
export async function post(request: APIRequestContext, path: string, data: unknown, status = 201) { const r = await request.post(path, { data }); expect(r.status(), `${path}: ${await r.text()}`).toBe(status); return r.json(); }
export async function assemblyFixture(request: APIRequestContext, existing?: { categoryId: string; id: string }, quantity=2) {
  const tag = randomUUID().slice(0, 8).toUpperCase();
  const category = existing ? { id: existing.categoryId } : await post(request, "/api/catalog/categories", { name: `M5 RAM ${tag}`, serialPolicy: "REQUIRED", requiresTest: true, active: true });
  const part = existing ?? await post(request, "/api/catalog/parts", { categoryId: category.id, name: "DDR4", partNumber: `RAM-M5-${tag}`, active: true });
  // Catalog alternatives are bidirectional. Register the relationship before using it in a LOM.
  // Creating the new model this way also preserves all existing alternatives of an M3 model.
  const alternate = await post(request, "/api/catalog/parts", { categoryId: category.id, name: "DDR4 alternate", partNumber: `RAM-ALT-${tag}`, active: true, alternativeIds: [part.id] });
  const cableCategory = await post(request, "/api/catalog/categories", { name: `M5 Cable ${tag}`, serialPolicy: "NONE", requiresTest: false, active: true });
  const cable = await post(request, "/api/catalog/parts", { categoryId: cableCategory.id, name: "Cable", partNumber: `CABLE-${tag}`, active: true });
  const product = await post(request, "/api/catalog/products", { partNumber: `PBH-M5-${tag}`, name: "M5 fixture", family: "SAB-HB", unitType: "DPE", chassisBrand: "SuperMicro", active: true });
  const rows = [{ categoryId: category.id, partModelId: part.id, quantity: 2, variable: false, optional: false, alternativeIds: [alternate.id], notes: "" }, { categoryId: cableCategory.id, partModelId: cable.id, quantity: 2, variable: false, optional: false, alternativeIds: [], notes: "" }];
  const bom = await post(request, "/api/catalog/boms", { productModelId: product.id, expectedLatestVersion: 0, reason: "مرجع آزمون قطعات", rows });
  const options = await (await request.get("/api/production/options")).json();
  const draft = { number: `M5-${tag}`, purposeId: options.purposes.find((p: { code: string }) => p.code === "PREPRODUCTION").id, lines: [{ productModelId: product.id, bomVersionId: bom.id, quantity }] };
  const preview = await post(request, "/api/production/preview", draft, 200);
  const created = await post(request, "/api/production/orders", { order: draft, expectedIdentifiers: preview.units.map((u: { identifier: string }) => u.identifier), confirmIdentifiers: true, acknowledgeGaps: preview.hasGap });
  const order = await (await request.get(`/api/production/orders/${created.id}`)).json();
  return { tag, part, alternate, cable, bom, units: order.units as { id: string; identifier: string; identifierSequence: number }[] };
}
export async function parts(request: APIRequestContext, id: string) { const r = await request.get(`/api/assembly/units/${id}`); expect(r.status(), await r.text()).toBe(200); return r.json(); }
