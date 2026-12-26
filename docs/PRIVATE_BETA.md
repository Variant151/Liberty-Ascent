# Liberty Ascent private beta

The beta and the main site are the same code. There is no separate copy to keep in step. Change the site on the `beta` branch, and see `SOLO_DEV_PLAYBOOK.md`, section 2, for how changes reach the main site.

## What each build publishes

| Build | Command | Result |
| --- | --- | --- |
| Beta and previews | `npm run build` | The full site |
| Main | `npm run build:main` | The notice page until `site-release.json` says `live`, then the full site |
| Notice in front, site behind `/beta/` | `npm run build:beta-site` | The notice at the root, with the full site at `/beta/` for invited people. libertyascent.org was last uploaded this way by hand. |

## Who can open it

Cloudflare Access asks for an emailed code on libertyascent.dev and its `pages.dev` addresses. Invite people in Cloudflare Zero Trust, not in the code. Use the **Emails** selector for each person.

Paths under `/beta/` have a second check. `functions/_middleware.js` verifies the signed Access token itself and answers 404 on any address it doesn't expect. It needs these runtime variables:

| Runtime variable | Value |
| --- | --- |
| `BETA_HOSTNAME` | The exact custom hostnames, separated by commas, with no scheme, port, or path |
| `BETA_ACCESS_TEAM_DOMAIN` | `https://<team>.cloudflareaccess.com` |
| `BETA_ACCESS_AUD` | Application Audience tag from the Access application |
| `BETA_ENABLED` | `true` to open `/beta/`, anything else to close it |
| `BETA_ONLY` | `true` to answer 404 everywhere except `/beta/` |

If the project uses Workers Free, set **Runtime > Fail open / closed** to **Fail closed** in the Pages project settings. Otherwise, going over the Functions quota can serve files without this check. [Pages routing and failure behavior](https://developers.cloudflare.com/pages/functions/routing/#fail-open--closed) · [Pages preview Access](https://developers.cloudflare.com/pages/configuration/preview-deployments/#customize-preview-deployments-access) · [Access token validation](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)

## Databases

`functions/_shared/site-databases.js` picks the database by address, so beta and preview visits never reach the main site's counts. Encrypted case records are the exception: both sites save them in the main database.

An older database, `liberty-ascent-beta`, is no longer used by the site. Its daily cleanup Worker is still deployed. The Worker's source and schema stay in `workers/beta-case-record-cleanup.js` and `migrations-beta/` until both are retired in Cloudflare.

## Checks before inviting more people

- Signed out, open the beta, a preview and their `pages.dev` addresses. Each should ask for a code and show no site content.
- Signed in, open each tool with made-up details. With the consent box unchecked, nothing should be sent to `/api/`.
- Run `npm run test:js`, `npm run test:analytics` and `node --test tests/private-beta-access.test.mjs`.
