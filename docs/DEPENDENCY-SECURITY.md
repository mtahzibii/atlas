# Targeted npm audit remediation — 2026-11-27

User verification received after applying the overrides: `npm audit` reports zero vulnerabilities, `npm ls` confirms effect 3.22.1 (including Prisma's deduplicated copy) and ExcelJS's uuid 11.1.1, Prisma Client generation and TypeScript succeed, and all 95 unit tests pass. The agent-side installation limitation described below is historical; the user's terminal has completed that installation and verification.

The reported five findings have two vulnerable dependency roots. Do not use `npm audit fix --force`: its proposed Prisma 6 / ExcelJS 3 downgrade conflicts with this application's APIs and Prisma 7 schema/configuration.

| Dependency | Existing version | Override | Reason |
| --- | --- | --- | --- |
| effect | 3.20.0 | 3.22.1 | GHSA-7589-6fvf-x4pw fixes Schema.TemplateLiteral regex denial of service. A root override covers both Prisma config and the shared React Hook Form resolver dependency. |
| uuid under exceljs | 8.3.2 | 11.1.1 | GHSA-w5hq-g745-h8pq fixes output buffer checks. Version 11 retains CommonJS needed by ExcelJS; version 12 removes CommonJS. |

Sources: [Effect advisory](https://github.com/advisories/GHSA-7589-6fvf-x4pw), [UUID advisory](https://github.com/advisories/GHSA-w5hq-g745-h8pq), [UUID module support](https://github.com/uuidjs/uuid).

Prisma and ExcelJS themselves retain their existing dependency ranges. The ExcelJS regression test exercises export/import of extended conditional formatting, the path using its CommonJS UUID v4 import.

Installation and lockfile regeneration could not complete in the agent terminal: npm registry DNS lookup returned `ENOTFOUND` and the patched packages were not cached (`ENOTCACHED`). **The installed versions and lockfile still require updating; this is not a verified clean audit.** Local tests with the previous installed dependencies are not evidence that the patched dependency tree passes. Run the following in the working terminal with npm registry access:

```powershell
cd E:\Atlas\Atlas_codebase
npm install
npm ls effect uuid
npm audit
npm run db:generate
npx prisma validate
npm run typecheck
npm test
```

Confirm every installed effect is 3.22.1 and ExcelJS resolves uuid 11.1.1. Review any remaining/new audit findings individually. `npm install` updates `package-lock.json`; commit it together with `package.json`, the regression test and this note after validation. Do not hand-edit lockfile integrity hashes or delete the existing lockfile to bypass resolution. Run the complete end-to-end suite before accepting the release.
