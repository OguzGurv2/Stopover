# Dependency versions

Checked against the npm registry on 2026-11-28 with `npm view <pkg> peerDependencies engines`.
Rule: newest **stable** release that every consumer's peer range accepts. Exact resolutions are
pinned by `pnpm-lock.yaml`; CI installs with `--frozen-lockfile`.

## Runtime and package manager

| Package | Version            | Reasoning                                                                                                                                          |
| ------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js | 22 LTS (`>=22.12`) | Vitest 5, Vite 8 and Prisma 7 all require `^22.12`. `.nvmrc` pins the major.                                                                       |
| pnpm    | 10.28.0            | `packageManager` field; pnpm 10 per team decision. Workspace protocol, strict `node_modules`, build scripts allow-listed in `pnpm-workspace.yaml`. |

## Language and tooling

| Package                | Version  | Reasoning                                                                                                                                                                                                                             |
| ---------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| typescript             | ~6.0.3   | npm `latest` is 7.0.2, but typescript-eslint 8.74 declares `typescript >=4.8.4 <6.1.0`, and `@nestjs/cli` 12 bundles `typescript ~6.0.2`. 6.0.x is the newest version the whole toolchain supports. Tilde range: TS minors can break. |
| eslint                 | ^9.39.5  | ESLint 10.16 is out, but `eslint-config-next` 16.4.6 depends on `eslint-plugin-react` 7.37.5 (peer `eslint ^9.7` at most) and `eslint-plugin-jsx-a11y` 6.10.2 (peer `^9`). 9.39 is the maintained 9.x line.                           |
| @eslint/js             | ^9.39.5  | Must match the ESLint major.                                                                                                                                                                                                          |
| typescript-eslint      | ^8.74.0  | Peer `eslint ^8.57 \|\| ^9 \|\| ^10`, `typescript <6.1`. Same instance is shared with `eslint-config-next` (one `@typescript-eslint` plugin, no redefinition errors).                                                                 |
| eslint-config-next     | ^16.4.6  | Kept in lock-step with `next`. Flat-config exports (`/core-web-vitals`).                                                                                                                                                              |
| eslint-plugin-jsx-a11y | ^6.10.2  | Same version `eslint-config-next` uses; we enable its full `recommended` set (Next only enables a subset).                                                                                                                            |
| globals                | ^17.14.0 | Browser/Node global definitions for the flat config.                                                                                                                                                                                  |
| prettier               | ^3.10.1  | Latest stable (4.x is alpha).                                                                                                                                                                                                         |
| vitest                 | ^5.1.2   | Peer `vite ^6.4 \|\| ^7 \|\| ^8`, `@types/node ^22 \|\| >=24`, engine `node ^22.12`. One root config with one project per package.                                                                                                    |
| vite                   | ^8.4.0   | Explicit so the Vitest peer is pinned, not auto-installed.                                                                                                                                                                            |
| tsx                    | ^4.23.15 | Runs `fixtures/generate.ts` with the `@stopover/source` condition.                                                                                                                                                                    |
| @types/node            | ^22.20.7 | Matches the Node 22 runtime rather than `latest` (26.x).                                                                                                                                                                              |

## Application libraries

| Package                                         | Version           | Reasoning                                                                                                               |
| ----------------------------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------- |
| zod                                             | ^4.6.7            | Contracts: schemas + inferred types, `z.discriminatedUnion` for events.                                                 |
| next                                            | ^16.4.6           | Latest stable (16.5 is preview). Peer `react ^18.2 \|\| ^19`, `node >=20.9`. Builds with Turbopack; `output: 'export'`. |
| react, react-dom                                | ^19.3.1           | Latest stable 19.x.                                                                                                     |
| @types/react / @types/react-dom                 | ^19.3.3 / ^19.3.0 | Tagged for TS 6.0.                                                                                                      |
| tailwindcss, @tailwindcss/postcss               | ^4.3.5            | Tailwind 4 via the PostCSS plugin, which Next's Turbopack pipeline runs.                                                |
| postcss                                         | ^8.5.34           | Required by `@tailwindcss/postcss` (`^8.5.25`).                                                                         |
| @nestjs/common, core, platform-express, testing | ^12.6.3           | Latest stable. NestJS 12 ships as ESM (`"type": "module"`), so `apps/api` is an ESM package; Express 5 underneath.      |
| @nestjs/cli                                     | ^12.0.15          | `nest build` / `nest start --watch`; bundles TS `~6.0.2`, consistent with ours.                                         |
| reflect-metadata, rxjs                          | ^0.2.2, ^7.8.2    | NestJS peers.                                                                                                           |
| @types/express                                  | ^5.0.6            | Express 5 types.                                                                                                        |

## Chosen for later phases (not installed yet)

| Package                | Version | Reasoning                                                                                                                                                                               |
| ---------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| prisma, @prisma/client | 7.10.1  | `prisma`'s `latest` dist-tag points at `8.0.0-rc.36`; 7.10.1 is the newest stable for both packages. Peer `typescript >=5.4`, engine `node ^22.12`. Pin both to the same exact version. |
| @playwright/test       | ^1.65.1 | Latest stable; Next 16 declares an optional peer `^1.51.1`. Engine `node >=20`.                                                                                                         |
| Redis client           | Phase 5 | Backend engineer chooses (`ioredis` or `redis`) and records it here.                                                                                                                    |

## Deliberately not used

- **TypeScript 7.0** and **ESLint 10**: excluded by the peer ranges above. Revisit when
  typescript-eslint and the React ESLint plugins widen their ranges.
- **Prisma 8 release candidates**: not stable.
- **tsup / bundlers for internal packages**: `tsc` already emits ESM + declarations; see
  [architecture.md](architecture.md#how-internal-packages-are-consumed).
