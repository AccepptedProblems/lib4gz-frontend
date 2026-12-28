# Lib4GZ frontend

The web apps for Lib4GZ, a learning platform for small teaching groups.

| Folder | What it is |
| --- | --- |
| `projects/web` | The app for students and teachers |
| `projects/admin` | The admin site, open only to accounts with the ADMIN role |
| `projects/shared` | Code both apps use, imported as `@shared/...`: the design system, components and sign-in |

`@env` is the environment file of the app being built. Code in `shared` never imports from an app.

| | web | admin |
| --- | --- | --- |
| Run | `npm start` (port 4200) | `npm run start:admin` (port 4201) |
| Run against a local backend | `npm run start:web:local` | `npm run start:admin:local` |
| Build | `npm run build` | `npm run build:admin` |
| Test | `npm test` (covers `shared` too) | `npm run test:admin` |
| Deploy the build | `firebase deploy --only hosting:web` | `firebase deploy --only hosting:admin` |

The admin site has no Firebase site yet. Create one, then name it once with
`firebase target:apply hosting admin <site>`. Until then, always deploy with `hosting:web`.
