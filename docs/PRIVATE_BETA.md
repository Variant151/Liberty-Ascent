# Liberty Ascent private beta

The beta is a separate copy of the site at `/beta/` on the existing Cloudflare Pages project. Change beta pages, assets, and scripts in `beta/` and beta handlers in `functions/beta/`. A beta-enabled build packages both versions in one Pages artifact. Test with fictional profiles and notices. Keep tester email addresses in Cloudflare Access.

## Build and access

From the repository root, run `node scripts/build.mjs` to build `dist/` without beta content. The Pages build command is the same and its output directory is `dist`. After setting up and checking the controls below, set the build variable `BUILD_PRIVATE_BETA=true` in the environment serving the canonical domain. The build then includes `dist/beta/`. Leave the variable unset for Pages previews. With an older stable-only build command, only stable files ship.

1. In Cloudflare Zero Trust, create a single self-hosted Access application on the existing canonical custom hostname. Add public hostname entries for both the exact `/beta` path and `/beta/*`. Use an Allow policy with the **Emails** selector for individually invited accounts and an identity provider such as One-Time PIN. Check for more-specific policies that could override it. Use authenticated human sessions and keep the invite group limited to operators until the hosted checks pass. [Self-hosted applications](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) · [Application paths](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/app-paths/) · [Access policies](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/).
2. In Pages project settings, set **Runtime → Fail open / closed** to **Fail closed** if using Workers Free. Otherwise, hitting the Functions quota can serve static files directly. Enable Pages preview Access for previews. That switch covers branch and deployment-hash aliases and leaves the production `<project>.pages.dev` hostname separate. The beta Function denies every hostname except the canonical custom hostname even when a visitor signs in to previews. Keep URL normalization to origin enabled and bypass any custom caching rule that would otherwise cache `/beta` or paths starting with `/beta/`. Check alternate custom-domain aliases as well. [Pages routing and failure behavior](https://developers.cloudflare.com/pages/functions/routing/#fail-open--closed) · [Pages preview Access](https://developers.cloudflare.com/pages/configuration/preview-deployments/#customize-preview-deployments-access) · [Pages hostname coverage](https://developers.cloudflare.com/pages/platform/known-issues/#enable-access-on-your-pagesdev-domain).
3. Configure the canonical Pages environment with the runtime variables below. Build variables and runtime variables have separate purposes. Leave `BETA_ENABLED` unset while validating the edge policy and binding. The Function checks the signature of the Access assertion and verifies its issuer, audience, expiry, and human identity. [Access token validation](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/).

| Runtime variable | Value |
| --- | --- |
| `BETA_HOSTNAME` | Exact canonical custom hostname, with no scheme, port, or path |
| `BETA_ACCESS_TEAM_DOMAIN` | `https://<team>.cloudflareaccess.com` |
| `BETA_ACCESS_AUD` | Application Audience tag from the Access application above |
| `BETA_ENABLED` | `true` to enable after the edge and binding checks pass |

## Serve only the beta

Set `BUILD_BETA_ONLY=true` when building the production release to omit the stable pages and assets. Set `BETA_ONLY=true` in the production runtime so the Pages Function returns a 404 for the homepage and other stable routes, including APIs. Keep the beta build and runtime switches unset for a disabled release during Access verification. Enable them only after the same Access, cache, and binding checks as the regular beta. Confirm the stable paths return 404 on the canonical hostname and the active Pages deployment, and keep historical deployment URLs protected by Access.

## Update and publish the beta

1. After the private-beta pull request is merged, branch from `main` for each update. The stable site and `beta/` have separate files. When the beta should mirror a feature, make the same change in both versions in one pull request. Keep beta links and API calls under `/beta/`, use fictional test data, and preserve the separate `BETA_DB` binding and opt-in analytics.
2. Run `node --test tests/*.test.mjs` with Node.js 24, then push the feature branch and merge the reviewed pull request. GitHub holds the source. The `liberty-ascent` Pages project publishes through Direct Upload.
3. Prepare a separate upload directory from the tested commit. Include `beta/`, `scripts/build.mjs`, `functions/_middleware.js`, `functions/_shared/`, and `functions/beta/`. Use the verified production Wrangler configuration in that directory with the Access settings and D1 bindings from this runbook, plus `BETA_ONLY=true` and `BETA_ENABLED=true` as runtime variables. Keep deployment credentials in the secret store.
4. From the upload directory, build and publish the beta-only artifact.

   ```sh
   BUILD_BETA_ONLY=true BUILD_PRIVATE_BETA=true node scripts/build.mjs
   npx wrangler pages deploy dist --project-name liberty-ascent --branch main
   ```

5. Confirm that signed-out visitors encounter Access, an invited user can load `/beta/`, and `/` still returns 404. Record the successful deployment as the **On** version. Keep a successful beta-only deployment with the gate disabled as the **Off** version. The initial Off deployment is `36ba475c`. In **Workers & Pages → liberty-ascent → Deployments**, use **Rollback to this deployment** to select either version while it is retained. Both versions keep the homepage disabled. [Pages rollbacks](https://developers.cloudflare.com/pages/configuration/rollbacks/).

For frequent updates, move shared UI code to a common source and keep the beta settings separate. A manual beta deployment workflow can then build from the shared source and publish only when an operator runs it.

## Beta database

Create a dedicated test D1 database named `liberty-ascent-beta` and bind it as `BETA_DB`. The existing Wrangler file sets `pages_build_output_dir` and is the source of truth when used for deployment. Add the entry below to the canonical environment's D1 configuration with that database's UUID. Preserve the existing `DB` entry. If using `env.production` overrides, specify both bindings under `env.production.d1_databases` and include all existing runtime variables for that environment. Confirm the two database IDs differ before applying anything. [Pages Wrangler configuration](https://developers.cloudflare.com/pages/functions/wrangler-configuration/) · [D1 bindings](https://developers.cloudflare.com/pages/functions/bindings/#d1-databases).

```toml
[[d1_databases]]
binding = "BETA_DB"
database_name = "liberty-ascent-beta"
database_id = "<beta D1 UUID>"
migrations_dir = "migrations-beta"
```

After deployment and migration authorization, use `npx wrangler d1 migrations apply liberty-ascent-beta --remote` with the corresponding Wrangler configuration and environment. `migrations-beta/0001_beta_storage.sql` creates the beta tables. Preview runtime should keep the beta disabled. Beta analytics use fixed categories and aggregate counts, with optional use-case tracking off by default. The beta handlers stamp both `beta_interest_counts` and `beta_use_case_counts` and their successful API responses with `source='beta'` on the server. The encrypted fictional case fixture uses `beta_encrypted_case_records` separately from analytics. [D1 migration directories](https://developers.cloudflare.com/d1/reference/migrations/).

Before enabling the beta, configure the beta case cleanup Worker. Copy `wrangler.beta-case-vault-cleanup.example.toml` to an untracked Wrangler file in the repository root and replace `REPLACE_WITH_BETA_D1_DATABASE_ID` with the same beta UUID. Deploy the Worker with `npx wrangler deploy --config <local-file>`. Beta case records expire after 30 days. The Worker's daily schedule removes expired rows and runs independently of Pages deployments.

Read the tagged beta reports directly from the dedicated database. Use the Wrangler configuration and environment that contain the beta database.

```sh
npx wrangler d1 execute liberty-ascent-beta --remote --file=queries/beta_interest.sql
npx wrangler d1 execute liberty-ascent-beta --remote --file=queries/beta_use_cases.sql
```

## Verification

Local checks exercise build packaging, access decisions with synthetic tokens, API binding isolation, and stable-file parity. Hosted verification covers the live Access policies, hosted aliases, Pages runtime fail-closed behavior, and remote database IDs.

To inspect the beta UI locally, build it and serve it on the loopback interface.

```sh
BUILD_PRIVATE_BETA=true node scripts/build.mjs
python3 -m http.server --bind 127.0.0.1 --directory dist 8787
```

Open `http://127.0.0.1:8787/beta/` for the browser-local flows. This static server exposes its files to the local browser without Access or APIs. Stop it before using `npx wrangler pages dev dist` to exercise Pages routing with the gate disabled. Run the beta tests with Node.js 24 to exercise the gate and API bindings with synthetic data.

```sh
node --test tests/*.test.mjs
```

Complete these hosted checks before expanding the invite policy.

- With the edge policy configured and runtime disabled, request `/beta`, `/beta/`, and beta paths in a signed-out session. The canonical host should require Access, and an authorized request that reaches the disabled Function should receive a 404.
- After verifying the controls, include the beta in the canonical build and enable the runtime gate for the operator group. In signed-out and non-invited browser sessions, test `/beta`, `/beta/`, `/beta/resources.html`, its extensionless alias, `/beta/styles.css`, a beta image and PDF, and each route under `/beta/api/` with GET and applicable write methods. Expect Access challenge or rejection with no beta content or write. Test the project `pages.dev` hostname, branch and deployment-hash aliases, and other custom aliases as well. Repeat after an invited visit to check that caches do not expose beta files.
- In an invited session on the canonical HTTPS hostname, open the beta and resource library, exercise local tools with fictional data, and verify assets and API requests stay under `/beta/`. Check that beta responses are private, no-store, and noindex. Verify the stable homepage, resource library, and existing routes still serve as expected.
- Verify opt-in analytics sends no request when unchecked. Submit one beta interest selection and one consented event with synthetic data. Compare the expected beta counts and `source` tag in `BETA_DB` against the stable database and confirm that only the beta tables contain the test changes. For a vault test, use the built-in fictional fixture and confirm create, read, delete, and expiration on the beta database.

To take the beta offline, disable the runtime gate and rebuild without `BUILD_PRIVATE_BETA`. Keep Access and fail-closed controls in place while any previous deployment that contains beta assets remains available. Recheck the canonical hostname and deployment aliases.
