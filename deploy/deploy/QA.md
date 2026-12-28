# Production 1.4.0 preparation

Base 6949e61. Compose config validated. Snapshot restored to an isolated local PostgreSQL 17 database after 26 migrations. All 47 application table contents and customer sequence compared after commit. All 215 storage files verified, including 197 file references. Docker Engine not accessible from the preparation environment. Linux build, runtime, browser access through Caddy, role grants and live rollback still require acceptance on target.
