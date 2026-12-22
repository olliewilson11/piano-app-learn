# One repository, two destinations

GitHub Pages serves the repository root at /piano-app-learn/. This is the public test site. Local imports, arrangement tools and guided lessons work without an upgrade. There are no server credentials or payment steps. Anyone who knows the URL can use this version. Review its visibility before charging elsewhere.

Cloudflare Pages serves a selected build at its own origin. The first deployment is a private rehearsal of the customer experience. The practice engine and audio run on the device. The server checks access to the preview and can optionally handle coach requests. Scores, history, favourites and purchases do not sync between origins. Use a consistent address for repeat visits.

## First private deployment

1. In Cloudflare Workers & Pages, create a Pages project using Git integration. Give the GitHub app access only to the existing piano-app-learn repository. Use main, no framework preset, the repository root, Node 24, build command `npm test && npm run build` and output directory `dist/preview`. Keep the root functions directory. Do not drag and drop the static folder, which omits the password protection.
2. Set the encrypted **PREVIEW_PASSWORD** secret for this Pages project in its production environment. Use 20–128 random printable ASCII characters without spaces. Keep it in a password manager. Deploy again if a secret was added after the build. The middleware returns 503 without a valid configuration. No OpenAI or payment key is needed.
3. In the Pages branch settings disable automatic production deployments and set preview branches to None. Keep the build on the chosen revision while experimenting on GitHub. To publish the latest main deliberately, create a Pages deploy hook for main and POST to it from a trusted environment. Treat its URL as a secret. Record the commit. Restore the previous successful deployment in Pages if a test fails.
4. Set the Pages Functions failure mode to **fail closed** so exhausted quotas cannot bypass the private access check. Use the included pages.dev address. Confirm a signed-out browser gets a password prompt on both the home page and /pieces/starter.musicxml. Sign in with username **piano** and the preview password. Check the actual domain on iPhone Safari. The app caches assets offline on an authorised device. Clear site data on shared devices after testing.
5. Open Library → Add a piece. Cancel the test checkout and verify the gate still appears. Confirm the test upgrade, import an authorised file and try Teach me. Reload the tab and open My music → Manage Premium → Switch to Free. Check that the saved score still plays and new imports are gated again.

To reproduce locally, run `npm run build` in a clean checkout. Put PREVIEW_PASSWORD in an ignored .dev.vars file and run `npx wrangler pages dev dist/preview --compatibility-date=2026-01-01` from the root. Use the local address Wrangler prints.

## Moving to paying customers

The private gate covers every request and uses Functions quota even for static assets. Check the current plan limits before inviting testers. For public scale, review rights first, use the checked public artifact, replace pilot middleware with account checks on protected APIs and serve static files directly from the CDN. The existing private deployment must remain isolated from live billing.

The checkout simulates access in one tab. It cannot protect software distributed to the browser. Use a payment provider's sandbox next, verify signed webhooks on the server, store subscription status against a user account, and test renewal, cancellation, failed payment and restoration. Enforce access and usage limits on each paid server operation. Keep previously imported music playable. See [coach limits](premium.md) and [release checks](beta.md).
