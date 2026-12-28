import type { BomSnapshotRow } from "./schemas";
export type Category = { id: string; name: string; serialPolicy: string; requiresTest: boolean; active: boolean };
export type Part = { id: string; categoryId: string; partNumber: string; companyCode: string | null; name: string; manufacturer: string; description: string; active: boolean };
export type Product = { id: string; partNumber: string; name: string; family: string; unitType: string; chassisBrand: string; controllerModel: string; description: string; active: boolean };
export type Customer = { id: string; name: string; code: string | null; abbreviation: string; address: string; activity: string; website: string; logoData: string; description: string; active: boolean };
export type Bom = { id: string; productModelId: string; version: number; derivedFromId: string | null; customerId: string | null; orderReference: string; reason: string; rows: BomSnapshotRow[]; createdAt: string; createdById: string | null };
export type CatalogData = { canImportV2?:boolean; unconfigured?:Product[]; latestVersions?:Record<string,number>; canDelete?:boolean; categories: Category[]; parts: Part[]; products: Product[]; customers: Customer[]; boms: Bom[]; alternatives: { fromId: string; toId: string }[]; canManage: boolean };
