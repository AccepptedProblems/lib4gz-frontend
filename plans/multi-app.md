# Two apps in one frontend repository: web and admin

Status: DONE 2026-12-28, commit `bc08914`. Both apps deployed the same day: `web` to the site it had, `admin` to
https://w4gz-admin.web.app (Firebase site `w4gz-admin`, created on the owner's word).

| Check | Before | After |
| --- | --- | --- |
| `web` start-up download | 435.00 kB | 435.06 kB |
| `web` and `shared` specs | 2,414 passed, 46 skipped (no WebGL) | the same 2,460 and one new, all passed |
| `web` screens (`screens.mjs`) | 76 | 73 identical, 3 within the noise of the renderer |
| `admin` | - | 298 kB, 9 specs |

The specs after the split ran with `ChromeHeadlessGL`, which also runs the 46. One Tangerine Fisher spec
(`sheet.spec.ts`, the opaque canvas) fails under that launcher, before the split too; it passes under the normal one.

## Why

The owner wants `lib4gz-fe` to hold several apps. Today's app becomes `web`. The second app is
`admin`, the admin site.

## Behaviour

- `web` looks and works exactly as today, at the same address, and people stay signed in.
- `admin` is a separate site with its own address and its own sign-in. Only an account with the
  ADMIN role gets in. Anyone else who signs in is signed out again and told the account is not an admin.
- The first version of `admin` has a sign-in screen, an empty home inside a simple frame with a
  Sign out button, and a "Page not found" screen.

## Layout

```
lib4gz-fe/
  angular.json            projects: web, admin
  package.json            one install for both apps
  projects/
    web/                  today's src/ and public/, moved as they are
    admin/                the new app
    shared/               code both apps use, imported as @shared/...
```

`shared` is plain source that each app compiles, with no build step and no published package.

| Goes to `shared` | Stays in `web` |
| --- | --- |
| `assets/design-system` and the global styles | Every screen, the navbar and the games |
| `shared/components` | The `/design-system` pages |
| `auth.service`, `token-store`, both interceptors, `auth.guard` | Registration, invites and Google sign-in |
| The auth models, `enums` and `api-error` | Every other service, model, pipe and util |

Two ties have to be cut first:

- `AuthService` clears the course cache itself on sign-out. `web` will do it at start-up by listening
  to the existing `SIGNED_OUT` signal, so `admin` does not carry the cache. The listener must exist
  even when no course was opened; otherwise one person's lessons stay on a shared computer.
- `AuthService` reads `environment`. Shared code imports `@env`, which each app's tsconfig points at its
  own environment file, so a missing address fails the build.

## Decisions

| Decision | Choice | By |
| --- | --- | --- |
| Names | `web` and `admin` | owner |
| Design system | One, in `shared`, used by both apps | owner, 2026-12-28 |
| Repository | Stays `lib4gz-fe`, one `package.json` | agent |
| Shared code | A `projects/shared` source folder | agent |
| Addresses | Separate site for `admin`, so its sign-in is never mixed with `web`'s | agent |
| Admin sign-in | Username and password only at first | agent |
| Local ports | `web` 4200 as today, `admin` 4201 | agent |
| API address | An `@env` import, not a run-time token: no spec has to provide it | agent |
| Shared specs | They run inside `npm test` | agent |
| Working copy | `lib4gz-fe` itself, no worktree | owner, 2026-12-28 |
| Commands | `npm start`, `npm run build` and `npm test` keep meaning `web`; `admin` gets `start:admin`, `build:admin` and `test:admin` | agent |

## Steps

0. Start from a clean tree: the uncommitted design system work is finished and committed first, then
   this work is done on top of it.
   Verify: `git status` is empty; the spec count and the build size are written down here.
1. Move `src/` and `public/` to `projects/web/` with `git mv`. Update `angular.json`, the tsconfigs,
   `karma.conf.js`, `firebase.json`, `deploy/deploy-dev.sh`, `check-styles.mjs` and the five scripts that
   read `dist/lib4gz-fe`. The build goes to `dist/web`.
   Verify: the same number of specs pass, the build size is unchanged, and `screens.mjs` renders the
   same screens.
2. Create `projects/shared`, cut the two ties, move the code in the table and update the imports.
   `check-styles.mjs` covers all three folders.
   Verify: all specs pass, plus a new one: sign-out clears the course cache with no course opened.
   Screens match step 1.
3. Create `projects/admin` with the first version above. Its guard asks the server (`GET /v1/users/me`)
   for the role and does not trust the copy in the browser.
   Verify: specs for an admin, a teacher, a student and an expired session; both apps build; both run
   together locally.
4. Prepare hosting: one Firebase target per app, so each deploys alone.
   Verify: `firebase.json` names both targets and each points at its own build folder. Nothing is deployed.

## Good to know

- The admin guard only hides screens. Each admin action must also be checked by the backend, as
  `grant-teacher` is today.
- The backend has one admin action, `POST /v1/users/{userId}/grant-teacher`, and no way to list or
  search users. Real admin screens need backend work first.
- The backend accepts requests from any origin, so a new address needs no change there.
- `roleGuard` in `web` lets everyone through. That is today's behaviour and this plan keeps it.

## Out of scope

- Admin features such as a user list or granting the teacher role: a plan of their own.
- Google sign-in in `admin`: it needs the new address added to the Google client.
