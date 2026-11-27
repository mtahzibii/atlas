import type { unitParts, partHistory } from "./service";
export type JsonDates<T> = T extends Date ? string : T extends (infer U)[] ? JsonDates<U>[] : T extends object ? { [K in keyof T]: JsonDates<T[K]> } : T;
export type AssemblyData = JsonDates<Awaited<ReturnType<typeof unitParts>>>;
export type Component = AssemblyData["components"][number];
export type HistoryData = JsonDates<Awaited<ReturnType<typeof partHistory>>>;
export type Match = { index: number; serial: string; level: string; message: string; identityId: string | null; testedPartId: string | null; location: { id: string; identifier: string } | null };
