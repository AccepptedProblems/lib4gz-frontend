# services

Owns: every HTTP call, the session, and the client cache. The guards in `../guards/`, the
interceptors in `../interceptors/` and `../shared/utils/api-error.ts` follow these rules too.

## Rules

- One service per backend resource. Each builds `${environment.apiUrl}/v1/...` itself.
- The API reference is the backend's generated document, served by a local backend at
  `http://localhost:8080/api/swagger-ui.html` when it runs with `API_DOCS_ENABLED=true`
  (the backend's local-run script sets that). The request and response types in
  `../shared/models/` are hand-kept copies of the backend payloads; change both together.
- Screens read server error text only through `apiErrorMessage(err, fallback)`. It returns
  the server's text for 4xx and 503 and `fallback` for everything else. Never read
  `err.error` in a component.
- The token travels in the `access_token` header.
- `token-store.ts` is the only code that reads or writes the token keys (`access_token`,
  `token_expiry`, `refresh_token`, `refresh_token_expiry`). It keeps no copy in memory: a tab
  must see the pair another tab just stored.
- A new endpoint under `/v1/auth/` must be checked against two lists: the public list in
  `../interceptors/jwt.interceptor.ts` (no token is sent) and the refresh exception in
  `../interceptors/error.interceptor.ts`.
- Refresh goes only through `AuthService.refreshSession`, which allows one request in flight.
  A refresh token is single use, so two refreshes with the same one waste a rotation.
- `jwtInterceptor` refreshes before a request when the access token has under 5 minutes left.
  `errorInterceptor` refreshes on a 401 from a non-auth call and retries once. `authGuard`
  refreshes before sending the person to `/login`.
- Only a 401 from refresh signs the person out. A network error or 5xx from refresh fails
  that one request and keeps the session. A permission failure is a 403 and reaches the
  screen.
- A refresh stores its new pair and user only if `getRefreshToken()` still returns the token
  it sent. Storage empty: it stores nothing, revokes the new refresh token and fails its
  callers with a 401. Another token in storage (another tab refreshed): it stores nothing,
  revokes the new refresh token and its callers get the reply.
- A refresh that fails with a 401 clears the session and revokes nothing. One that fails
  otherwise revokes the token it sent only if storage is empty by then; with a token in
  storage it does nothing.
- After `refreshSession()`, every caller sends with the access token `getAccessToken()`
  returns, never the one in the reply.
- `logout()` clears the session first, then revokes the stored refresh token. During a
  refresh it never revokes the token that refresh sent: it revokes the stored token only
  when that differs. A refresh counts as in flight until it settles, before its callers
  hear of it.
- Every clearing of the session fires `SIGNED_OUT` (in `auth.service.ts`) at once. A root service
  outside this folder that keeps something of the signed-in person listens to it and drops it.
- Every revoke posts to `/logout` through `AuthService.revokeOnServer` and ignores the result.
- `refreshSession` stays `shareReplay({ bufferSize: 1, refCount: false })`: a refresh settles
  after every caller has unsubscribed.
- `AuthService.setCurrentUser` is the one place that stores the signed-in user.
- `roleGuard` always returns true. Gate the UI with `AuthService.hasRole`; only the server
  enforces roles.
- Every sign-in success navigates to `afterSignInCommands()` from `pending-invite.ts`, never
  to `/`. It takes the remembered invite once and falls back to `/`.
- `pending-invite.ts` keeps the invite's token alone, never a path, in `sessionStorage`, and
  returns `['/invite', token]` only for a value matching `^[A-Za-z0-9_-]{20,64}$`.
- The invite calls are not under `/v1/auth/`. `GET /v1/invites/{token}` is public on the
  server.

## The bell's number (`notification.service.ts`)

- `refreshCount()` skips while a count call is in flight and for 30 seconds after the last
  answered one. A failed call keeps the number and starts no gap. Opening the bell must not
  call it.
- Opening the bell sets the number with `clearCount()`, never `unseenCount.set(0)`: it also
  drops a count call in flight, whose late answer would bring the old number back.

## Paged lists

- A paged call returns `CursorPage<T>` (`{ items, nextCursor }`) and always sends `limit`.
  `cursor` is left out for the first page. The cursor is opaque: never read or build one.
- Empty, null and blank options (`cursor`, `status`, `q`, `moduleId`) are left off the wire.
- `shared/utils/cursor-pager.ts` keeps the cursor of each page visited; going back asks the
  server again with the remembered cursor. It holds no rows.
- `CourseService.get(id, 'pendingCount')` is never cached and adds `pendingEnrollmentCount`
  for a teacher of the course.

## Client cache (`course-cache.service.ts`)

- Cached reads: the syllabus always; a lesson, a summary, a lesson's exercise list and a
  lesson's submissions only when the caller passes `courseId`. Lesson and exercise reads
  skip the cache whenever `expand` is used, because expanded payloads carry data for the
  caller alone (their draft, a teacher's submission count). Module reads are never cached.
- A screen opts in by passing `courseId` to the service method. It never uses
  `CourseCacheService` itself. The `courseId` must be the resource's real course.
- Every service method that changes course data (course, enrollment, module, lesson,
  summary, exercise, question, submission), reorders included, ends with
  `tap(() => this.cache.bustFreshness())`. A new one must too. The draft autosave,
  `SubmissionService.createOrUpdate`, deliberately does not. `RaceService` and
  `FisherService` touch nothing the cache holds and do not bust it, nor does
  `NotificationService`. `InviteService.accept`
  busts; its other three calls do not.
- Changing the shape of a cached response type needs a new `DB_NAME`, with the name it replaces
  in `PREVIOUS_DB_NAME`. Never raise `DB_VERSION` of a name a deployed app opens and never
  delete that name: the tabs still on that app then load for ever.
- Logout empties the database of `PREVIOUS_DB_NAME` too. Open that one only without a version
  number, and never leave it created where it did not exist: the older app would find it
  without its store.
- Use the cache's own database only through `openDb()`, and treat its rejection as a cache
  miss. Never await `openDB` directly: it can pend for as long as another tab stays open, and
  a queued open gets no `blocked` event.
- Cache entries are keyed by the `user_id` in localStorage and wiped on logout.
- `AuthService` injects `CourseCacheService`, never the reverse. `MeService` must not inject
  `AuthService`. Either would be an import cycle.
- Tokens are compared by equality only, never against the clock.
- A negative server token means the caller may not read that type: `cachedGet` neither serves
  nor writes an entry, it only runs `fetch$`.

## Gotchas

- `ProgressService` keeps `lib4gz_progress` and `lib4gz_last_visited` in localStorage. They
  are not per user and logout does not clear them.
- `UserService` is an empty class.
- `src/environments/environment.ts` holds the absolute backend URL and is what production
  builds and `ng test` use. `/api` applies only to the development configuration.

## Verify

Specs: `auth.service.spec.ts`, `course-cache.service.spec.ts`,
`registration-flow.service.spec.ts`, `race.service.spec.ts` (the race calls' method, path and
body, the bank's calls (the page and counts reads, add, change one, delete one), the draw call and the wallet's
owned items and draws left), `fisher.service.spec.ts` (every Tangerine Fisher call's method, path and
body), `enrollment.service.spec.ts` (the paged read only), `attachment.service.spec.ts` (the upload's
multipart part, name and path, its progress, and the remove call), `invite.service.spec.ts` (each
invite call's method, path and body, and that only `accept` busts the cache),
`pending-invite.spec.ts` (kept, taken once, a malformed value goes home), `review.service.spec.ts`
(every review call's method, path and body, which calls bust the cache, and that a 204 is null),
`notification.service.spec.ts` (each notification call's method, path and body, when
`refreshCount` asks, `clearCount`, and the reset on sign-out).
The other services have none.
