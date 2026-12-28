import { z } from "zod";

export const pageSizes = [5, 10, 20, 50, 100] as const;
export type PageSize = (typeof pageSizes)[number];
export const defaultPageSize = 10;

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.preprocess(value => value === undefined ? defaultPageSize : Number(value), z.literal(pageSizes)),
});

export function readPageSize(value: unknown): PageSize {
  const size = Number(value);
  return pageSizes.find(option => option === size) ?? defaultPageSize;
}
