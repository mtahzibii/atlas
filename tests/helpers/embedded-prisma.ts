import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { EventEmitter } from "node:events";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
// Test-only bridge: Prisma's real PostgreSQL adapter, one serialized embedded
// connection. This does not emulate a network or concurrent PostgreSQL sessions.
export function embeddedPrisma(database: PGlite) {
  const query = async (input: string | { text: string; values?: unknown[]; rowMode?: "array"; types?: { getTypeParser: (oid: number, format: string) => (value: string) => unknown } }, params?: unknown[]) => {
    const config = typeof input === "string" ? { text: input, values: params } : input;
    const oids = [...Object.values(pg.types.builtins),1000,1001,1005,1007,1009,1014,1015,1016,1021,1022,1115,1182,1185,1231,199,2951,3807];
    const parsers = config.types ? Object.fromEntries(oids.map(oid=>[oid,config.types!.getTypeParser(oid,"text")])) : undefined;
    const result = await database.query(config.text, config.values, { rowMode: config.rowMode, parsers });
    return { ...result, rowCount: result.affectedRows ?? result.rows.length };
  };
  class EmbeddedPool extends pg.Pool {
    constructor() {
      super({ max: 1 });
      this.query = query as typeof this.query;
      this.connect = (async () => Object.assign(new EventEmitter(), { query, release() {} })) as typeof this.connect;
      this.end = async () => {};
    }
  }
  return new PrismaClient({ adapter: new PrismaPg(new EmbeddedPool()) });
}
