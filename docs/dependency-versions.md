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

## Added in Phase 2

| Package                                 | Version             | Reasoning                                                                                                                                                           |
| --------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| idb                                     | ^8.0.4              | Promise wrapper over IndexedDB (about 1 KB gzip); keeps the store code readable without hiding transactions.                                                        |
| @testing-library/react, dom, user-event | ^16.3, ^10.4, ^14.6 | Component tests through roles and accessible names. React 19 peer.                                                                                                  |
| @testing-library/jest-dom               | ^8.0.0              | DOM matchers; v8 declares a Vitest 5 peer.                                                                                                                          |
| happy-dom                               | ^21.0.4             | Test DOM. Chosen over jsdom 31: it implements `<dialog>.showModal()`, which the Dialog relies on, and jsdom 31 requires Node `^22.22.2`, stricter than our engines. |
| fake-indexeddb                          | ^6.2.8              | Runs the real IndexedDB store code in unit tests.                                                                                                                   |
| @playwright/test                        | ^1.65.1             | E2E against the static export (was planned in Phase 1).                                                                                                             |
| @axe-core/playwright                    | ^4.14.1             | Accessibility checks in the E2E suite.                                                                                                                              |
| Fonts (files, not packages)             | —                   | Atkinson Hyperlegible Next and Barlow Condensed woff2 files committed with their OFL licences, loaded with `next/font/local`.                                       |

## Added in Phase 3

No new packages. `@stopover/web` now depends on the workspace package `@stopover/experimentation`.
The statistics tests hardcode reference values computed once with SciPy 1.18.1, statsmodels 0.15.0
and mmh3 5.3.1 by `packages/experimentation/reference/reference_values.py`; Python is not part of
the build, the tests or CI.

## Added in Phase 4

No new packages. Percentile tests hardcode reference values computed once with NumPy 2.5.3 by
`packages/domain/reference/percentile_reference.py`; as in Phase 3, Python is not part of the
build, the tests or CI.

## Chosen for later phases (not installed yet)

| Package                | Version | Reasoning                                                                                                                                                                               |
| ---------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| prisma, @prisma/client | 7.10.1  | `prisma`'s `latest` dist-tag points at `8.0.0-rc.36`; 7.10.1 is the newest stable for both packages. Peer `typescript >=5.4`, engine `node ^22.12`. Pin both to the same exact version. |
| Redis client           | Phase 5 | Backend engineer chooses (`ioredis` or `redis`) and records it here.                                                                                                                    |

## Deliberately not used

- **TypeScript 7.0** and **ESLint 10**: excluded by the peer ranges above. Revisit when
  typescript-eslint and the React ESLint plugins widen their ranges.
- **Prisma 8 release candidates**: not stable.
- **tsup / bundlers for internal packages**: `tsc` already emits ESM + declarations; see
  [architecture.md](architecture.md#how-internal-packages-are-consumed).
