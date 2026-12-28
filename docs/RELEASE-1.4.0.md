# HPDS Atlas 1.4.0

## Package revision 2 (v1.4.0-r2)

The dashboard header and sidebar now display the application version from package.json. Use v1.4.0-r2 for this corrected source or v1.4.0 for the original package. The application version remains 1.4.0. No database changes are required for this fix.

Release date 2026-12-19 · Previous application release v1.3.0

## Changes

- Catalog dependency previews and retirement controls for administrators. Historical device records stay linked to their original catalog data.
- Product family filtering, production order numbers and sorting, customer website links, and consistent row actions with permission checks.
- Numbered navigation and smaller filter controls. Consistent status colors in device lists, customer records and order details.
- Device LOM grouped by line and actual model, with quantities, node labels, individual serial editing, and serial test indicators.
- Shared loading indicators and subtle random background highlights that pause when loading finishes.
- Consistent spreadsheet and PDF controls. Device exports include active product family and production ID filters in the report header.

## Performance

Default device and production order lists use fewer database round trips. See QA-1.4.0.md for measurements and verification scope.

## Upgrade and rollback

Use the source archive or clone the verified Git bundle. Keep secrets, databases, private uploads and local configuration outside the release. Use the supported Node version from package.json, install locked dependencies, generate Prisma Client and build the application. Test against a separate database first.

Before switching versions, take a consistent database and file backup and verify that it can be restored. Keep the existing deployment and its environment configuration available. No Prisma schema change or new migration is included relative to v1.3.0. Check migration status before switching. Never reset an existing database or run demo seed as part of this upgrade.

For application rollback, stop new writes, use the previous deployment or check out v1.3.0 into a separate directory, install its dependencies and rebuild with its configuration. Point the service back to the prior build. Verify login, orders, device details, files and reports before reopening writes. Application rollback does not undo data edits. Restore a matching database and file snapshot only if needed, in an isolated location first, reconciling later writes before cutover.

This is an application source release. The v1.3.0-production.1 deployment package has a separate history and is not an updated container image for this tag.
