# HPDS Atlas v1.4.0 verification

## Package revision 2 (v1.4.0-r2)

TypeScript validation and a server-rendered dashboard check for v1.4.0 passed after the display fix. The full suite and timing results below are from the original release.

Date: 2026-12-19. Scope: application source on local Windows, Node 24, PostgreSQL and Chromium-based browser. No Linux deployment or container rollout was performed.

## Results

- Vitest: 166 tests across 27 files on a disposable local database copy, including database-backed checks and list comparisons.
- Playwright: 88 distinct project/test combinations (44 desktop and 44 tablet) passed across runs. Results combine the initial suite and focused retries after fixes, including narrow-screen navigation. They are not a single uninterrupted run.
- Production build: Next.js standalone build and TypeScript validation passed. Standalone smoke checks used the isolated test database and verified health and the login form.
- Regression checks included DAE identity and parent links in the order wizard, serial tracking links, report exports by family and production ID, and the Excel result for the selected device. The device PDF scenario now targets its own fixture instead of exceeding the report size limit on a populated database.

## Read performance

Median service time in milliseconds from 30 alternating warm measurements per implementation on the local database. The default unfiltered summary comparison used page 1 with 10 rows and checked equal results.

| Read | SQL statements before / after | Median ms before / after |
| --- | --- | --- |
| Devices | 5 / 2 | 10.73 / 7.62 |
| Production orders | 6 / 2 | 10.44 / 7.39 |
| Filter options | 3 / 1 | 5.32 / 5.15 |

Open units may require an additional workflow read. Results measure local service calls and exclude network latency, browser rendering and cold starts. They do not predict production throughput.
