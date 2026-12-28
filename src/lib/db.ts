import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { Prisma, PrismaClient } from "@/generated/prisma/client";

// Next.js may load several route bundles and reload them while requests are active.
// Keep the pool independent of each generated Prisma client's lifecycle.
const schemaKey = "serialized-tx-v1:" + JSON.stringify(Object.values(Prisma.ModelName).map(model => [
  model, Reflect.get(Prisma, model + "ScalarFieldEnum"),
]));

type DatabaseCache = {
  pool: Pool;
  client: ReturnType<typeof createClient>;
  schemaKey: string;
};

const processCache = globalThis as typeof globalThis & { atlasDatabase?: DatabaseCache };

export function getDb() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL تنظیم نشده است.");

  const cached = processCache.atlasDatabase;
  const available = cached && !cached.pool.ending && !cached.pool.ended;
  if (available && cached.schemaKey === schemaKey) return cached.client;

  const pool = available ? cached.pool : new Pool({
    connectionString,
    connectionTimeoutMillis: 5000,
    allowExitOnIdle: true,
    max: 10,
  });
  const client = createClient(pool);
  processCache.atlasDatabase = { pool, client, schemaKey };
  return client;
}

// A transaction owns one pg connection. Prisma may resolve related records
// concurrently, so queue only operations on that connection, never the pool.
class AtlasPg extends PrismaPg {
  override async connect() {
    const adapter=await super.connect();
    const start=adapter.startTransaction.bind(adapter);
    adapter.startTransaction=async isolation=>{
      const tx=await start(isolation);
      let tail=Promise.resolve();
      function enqueue<T>(work:()=>Promise<T>){
        const result=tail.then(work);
        tail=result.then(()=>undefined,()=>undefined);
        return result;
      }
      const query=tx.queryRaw.bind(tx),execute=tx.executeRaw.bind(tx);
      const commit=tx.commit.bind(tx),rollback=tx.rollback.bind(tx);
      tx.queryRaw=sql=>enqueue(()=>query(sql));
      tx.executeRaw=sql=>enqueue(()=>execute(sql));
      tx.commit=()=>enqueue(commit);
      tx.rollback=()=>enqueue(rollback);
      return tx;
    };
    return adapter;
  }
}

function createClient(pool:Pool) {
  return new PrismaClient({
    adapter: new AtlasPg(pool, { disposeExternalPool: false }),
  }).$extends({
    name: "activeProductionRecords",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (["ProductionUnit","ProductionOrder","Customer"].includes(model) &&
              /^(find|count|groupBy|aggregate|update)/.test(operation)) {
            const input = args as {where?:Record<string,unknown>};
            input.where = {...input.where, deletedAt:null};
          }
          return query(args);
        },
      },
    },
  }) as unknown as PrismaClient; // Query-only filter preserves all model inputs and results.
}