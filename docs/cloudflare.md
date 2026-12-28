# Deploy Piano Practice on Cloudflare

**Goal** — Open a password-protected version of Piano Practice on your iPhone, try Free and Premium, and practise releasing an update safely. Keep the existing [GitHub test site](https://olliewilson11.github.io/piano-app-learn/) running independently.

Allow about 30–45 minutes for your first run. Use a laptop for the dashboard and your iPhone for the final checks. Start on **Cloudflare Free** with the included HTTPS address. You need access to GitHub and your email. You can leave the domain, payment provider, database and AI keys for later.

**How to use this guide** — Follow the numbered steps in order. The quoted prompts are for Codex. Copy one when you reach it, replacing any square brackets. You keep control of accounts, credentials and release decisions. Keep passwords, login codes, secret URLs, customer data and API keys out of chat and GitHub.

## 1. Understand the two sites

A **repository** stores the project and its history. A **commit** is a saved revision, identified by a string called a SHA. The branch called `main` points to the latest revision. A **build** prepares files to serve. A **deployment** makes a particular build available at a web address.

| | GitHub Pages | Cloudflare Pages |
|---|---|---|
| Purpose | Public testing and experiments | Private rehearsal of the customer journey |
| Address | `olliewilson11.github.io/piano-app-learn/` | Your project’s `*.pages.dev` address |
| What gets served | Existing project files | Selected files in `dist/preview` and server functions |
| New imports | Available immediately | Simulated Premium upgrade |
| Piano listening | Combined model when available | Standard local listener and piano profiles |
| Updates | Follow the existing GitHub workflow | You choose when to release after setup |

**How to read a web address** — In `https://my-project.pages.dev/api/coach`, HTTPS encrypts the connection, `my-project.pages.dev` identifies the site and `/api/coach` is the path the browser requests. An API gives the app a defined way to ask server code for data.

**Why a web app?** One release reaches phones and computers. Safari can open it directly and add it to the Home Screen. HTTPS lets the browser ask for microphone access. On iPhone, plan to use the microphone. MIDI support varies by browser. Native development can wait until device testing identifies a specific limitation that justifies it.

**Why Cloudflare?** Its global network can serve the app near the learner. A **Worker** runs small pieces of server code when a request arrives. Cloudflare runs the servers and adds capacity as traffic rises, within your plan limits. **Pages Functions** are one way to deploy that code on Workers. Cloudflare recommends Workers Builds for new projects. This project already has a Pages build, password middleware and coach Function. Reusing them keeps this first release small and gives us a path to move the server code to a standalone Worker later.

**What happens when you open the app**

1. Safari asks Cloudflare for the home page. A Function called [middleware](../functions/_middleware.js) runs before the requested page, file or API. It checks the shared rehearsal password.
2. Once authorised, Safari downloads the app. It plays sounds, follows the score and checks piano notes on the device. A note you play needs no network round trip.
3. The optional [coach API](../functions/api/coach.js) is a separate address where the app can ask for a lesson plan. It stays off for this deployment. A future AI request can run in the background while local practice starts.

**Cost check** — The documented Free allowances include [500 Pages builds per month](https://developers.cloudflare.com/pages/platform/limits/) and [100,000 Workers and Functions requests per day combined](https://developers.cloudflare.com/pages/functions/pricing/). Each protected file uses a request. One visit can load many files. Watch actual usage before inviting testers. A domain, paid AI calls and payment processing have separate costs.

## 2. Check the version you are about to release

**You** — Open [the repository](https://github.com/olliewilson11/piano-app-learn) on GitHub. Select `main`. Note the short commit identifier above the file list. Leave the existing GitHub Pages settings alone.

**Codex** — I prepared a single build command, pinned Node 24, added an explicit all-routes rule and provided a signed-out check. The build runs the gate, coach and offline-file tests, checks the inventory and creates the private bundle. The full audio tests run separately because they need FFmpeg. Use this prompt before the first deployment or after new changes.

> In olliewilson11/piano-app-learn check the current remote main revision. Run npm test, the relevant browser tests and npm run build:preview in a clean checkout. Verify the preview edition, protected routes, checkout and disabled coach with local Wrangler. Tell me the short commit SHA to look for, any failures and whether it is ready for a private rehearsal. Do not deploy or change accounts.

**Checkpoint** — The revision matches GitHub and the build prints “Private preview ready”. The rights inventory can report pending reviews here. The separate public build is deliberately blocked while reviews remain open. Keep this rehearsal to your own authorised testing.

## 3. Create and secure your Cloudflare account

**You** — Sign up at [Cloudflare](https://dash.cloudflare.com/sign-up), verify the email and enable two-factor authentication in your profile. Save the recovery codes privately. If the dashboard offers to add a domain, go to **Workers & Pages** instead. You can use the generated address without changing nameservers or buying anything.

Use a password manager to create a **separate** random password for the rehearsal. Use 32 random letters and digits. Save it as “Piano Practice private preview” with username **piano**. This password is shared by the test site, separate from your Cloudflare login. The code accepts 20–128 printable ASCII characters without spaces.

**Checkpoint** — You can sign in to Cloudflare and GitHub. You have the separate preview password in your password manager.

## 4. Connect the existing repository

**You** — In the [Workers & Pages dashboard](https://dash.cloudflare.com/?to=/:account/workers-and-pages) select **Create application**. Find the **Pages** link, often near the bottom under **Get started** or **Continue to Pages**. Select **Import an existing Git repository**, then **GitHub**.

1. Authorise Cloudflare’s GitHub app. Choose **Only select repositories** and select `olliewilson11/piano-app-learn`.
2. Select that repository in Cloudflare and choose **Begin setup**.
3. Enter the settings below. Keep the repository root as the working directory so Cloudflare discovers the `functions/` folder. Dragging just the output files into the dashboard would omit the password check.

| Dashboard field | Enter | Why |
|---|---|---|
| Project name | `piano-practice-rehearsal` or an available variation | Determines the stable address |
| Production branch | `main` | Selects our existing code |
| Framework preset | None | Browser JavaScript needs no framework |
| Build command | `npm run build:preview` | Runs the checks and builds the rehearsal |
| Build output directory | `dist/preview` | Publishes only the prepared files |
| Root directory | Leave blank | Makes both the build and Functions discoverable |
| Node version | Supplied by `.node-version` | Node 24 runs the build tools |
| Optional build variable | `SKIP_DEPENDENCY_INSTALL` = `true` | This specific build uses Node’s built-in tools and checked-in files |

**Why does it say Production?** Cloudflare calls the main address of each project its Production environment. Our project is a private rehearsal. The app’s edition is still `preview`. Cloudflare’s separate Preview environment is for other Git branches.

Choose **Save and Deploy**. Leave the password unset for this first build. Look for a successful build, compilation of Functions and the expected commit in **Deployments**. Save the stable project address from the dashboard, excluding any deployment-specific prefix.

**Checkpoint** — Open that address in a new private window. **503 Private preview unavailable** is the intended result while the secret is missing. Seeing the app directly at this point means the gate is missing. Take the project offline or delete that deployment, leave GitHub alone and use the troubleshooting section before continuing.

## 5. Lock the rehearsal to the version you chose

**You** — Open the project’s **Settings**. Set the branch controls and failure mode before enabling the password.

1. Under **Build → Branch control**, turn off **Enable automatic production branch deployments**. Set automatic preview deployments to **None**. Save. Future pushes can update the GitHub test site without changing this rehearsal.
2. Under **Runtime → Fail open / closed**, select **Fail closed**. Save. If the free Functions quota runs out, the service should return an error instead of serving files without the password check.
3. Under **Variables and Secrets**, choose the **Production** environment. Choose **Add**, name it `PREVIEW_PASSWORD`, paste the random password directly from your password manager, and choose **Encrypt** or type **Secret**. Save. Leave `PREMIUM_INVITE`, `OPENAI_API_KEY` and billing credentials unset.
4. Go to **Deployments**. Open the successful build, check the SHA and use **Retry deployment** to rebuild with the secret. If this option is unavailable, use the manual release procedure in step 8 after checking that `main` still points to the intended commit.

**Why deploy again?** A secret is an encrypted server setting. Cloudflare binds it to a new deployment. Saving the setting alone does not update the running version.

**Checkpoint** — A fresh private window should now show a browser password challenge. Cancel it for now. If the site shows plain 503 again, check the secret name, length, environment and deployment time.

## 6. Verify access before signing in

**Codex** — Give me only the project’s ordinary HTTPS address. The check sends no password and makes no AI calls.

> Run npm run check:preview -- https://[your-project].pages.dev for my Piano Practice rehearsal. Report the HTTP status and password challenge for the home page, JavaScript, starter score and coach API. Stop if anything is accessible without authentication. Do not request a password or make changes to Cloudflare.

**You** — Expect four **401** responses. That means each request was challenged. In a fresh private window try the project address and then the same address with `/pieces/starter.musicxml` appended. Both should prompt. Try a wrong password once. It must fail. Then enter username **piano** and the saved rehearsal password on the correct HTTPS domain.

**Checkpoint** — You see Piano Practice only after signing in. The shared password protects the rehearsal URL. Individual learner accounts, subscription checks and recovery still need to be built. Browsers can remember HTTP credentials. Close all private windows between signed-out tests. The app can cache files offline, so use a trusted device.

## 7. Walk through the customer experience

**You** — Use the stable project address for these tests. A different hostname gets separate browser storage, even if the screen looks identical. GitHub progress, profiles, imported music, microphone permission and first-visit acknowledgement stay on the original site.

| Try this | Expected result |
|---|---|
| Open the site on your iPhone in Safari | Acknowledge the real-piano recommendation once. Reload and verify it stays gone. |
| Try setup, then Learn → Theory | The mic is the initial choice. Enable it when ready, play middle C and compare the Heard note with C4. |
| Choose Screen keys, then return to the lesson | The keys work and a small reminder appears. You can switch back to your piano. |
| Open Songs, preview a piece and choose Practice | Sound works on the phone. Start a lesson, rotate the phone and check the score stays usable. |
| Open Songs → Add a piece → Continue to checkout → Cancel | The app stays Free and the next import still offers Premium. |
| Repeat and choose Confirm test upgrade | It shows £0.00. No card details or charge. Reload the same tab and import a MIDI or MusicXML file you have permission to use. |
| Open Practice for the import, then My music → Manage Premium → Switch to Free | Saved music still opens. New imports require another test upgrade. |
| Open GitHub Pages separately | Add a piece goes straight to the file picker as before. |

The upgrade uses tab storage. Closing the tab can reset it. On a shared device, remove site data after testing. That also removes local progress and imports for that site. Use a dedicated test profile where possible.

**Codex, if anything fails**

> In Piano Practice on [device and browser], I opened [site and short SHA] and tried [steps]. I expected [result] but saw [actual result]. Reproduce it, fix it in the shared repository, add a regression test and retest both editions. Keep Cloudflare on its current deployment until I choose to update it.

## 8. Release a change deliberately

**Codex** — Use the preflight prompt in step 2. Record the approved SHA and keep the previous working Cloudflare deployment available. A **deploy hook** is a private URL that starts a build of a branch’s current revision. It cannot pin a particular SHA. Pause other changes to `main` during the release.

**You** — In **Settings → Build → Add deploy hook**, call it “Release Piano rehearsal” and choose `main`. Save the generated URL in your password manager. Anyone with the URL can trigger builds. Never paste it into chat or put it in a document or repository.

For each release, verify `main` still matches the approved SHA. Send the hook a POST request from your own computer. POST asks a service to perform an action. Use one of the following options. Paste the secret URL only at the hidden prompt. The command history will contain the instructions without the URL.

**macOS or Linux** — Open Terminal and run this command.

```bash
bash -c '
  read -rsp "Cloudflare deploy hook URL: " hook && echo &&
  curl -fsS -X POST "$hook"
'
```

**Windows** — Open PowerShell and run these lines.

```powershell
$hook = Read-Host "Cloudflare deploy hook URL" -AsSecureString
$url = [System.Net.NetworkCredential]::new("", $hook).Password
try {
    Invoke-RestMethod -Method Post -Uri $url
} finally {
    Remove-Variable hook, url
}
```

**Checkpoint** — The hook starts a job. Open **Deployments** to see whether it succeeded and compare the deployed SHA. Repeat steps 6 and 7. Record the date, deployment ID, SHA and result. If the hook leaks, delete it and create a new one.

## 9. Recover a working version

**You** — If a release breaks, open **Deployments → All deployments**. Find the last successful, tested Production deployment. Open its three-dot menu and select **Rollback to this deployment**. Confirm and repeat step 6 before using the site. Avoid rolling back to the initial unconfigured 503 build.

A rollback changes the version served at the project address. It leaves GitHub and local learner data intact. Check the password challenge again, especially after rotating secrets. Old deployment URLs can remain reachable. Review and remove obsolete deployments if access needs revoking. A rollback cannot erase files already cached on someone’s device.

**Codex**

> Compare the working commit [SHA] with the failed commit [SHA]. Reproduce [symptom], add a regression test and fix it on main. Rebuild the private preview, report the checks and tell me which revision to release. Leave Cloudflare unchanged.

### Keep a release record

Use a row in a private notebook for each release. These fields help identify the correct rollback target when more than one revision was deployed on the same day.

| Record | What to keep |
|---|---|
| Date and goal | The change you wanted to test |
| Git revision | The short SHA approved in step 2 |
| Cloudflare deployment | The deployment ID and stable site name |
| Checks | Signed-out results, device and browser, Free and Premium outcomes |
| Decision | Keep or roll back, and the previous working deployment ID |

Keep passwords, deploy hooks and personal learner information out of this record.

## Troubleshooting

| Symptom | What to check |
|---|---|
| Dashboard asks for a Worker deploy command | Return to Create application and follow the Pages link. |
| GitHub repo missing | In GitHub’s installed applications, check Cloudflare has access to this repository. |
| Build failed | Look at the first failing command. Verify the root, Node version and `npm run build:preview`. The output directory must be fresh. Avoid publishing the repository root. |
| Site opens directly in a fresh signed-out browser | Stop sharing it. Take the affected deployment offline. Verify the Functions build, `_routes.json` and Fail closed setting. |
| Password keeps failing | Use username `piano`, check Production secrets and redeploy. Try a clean browser session. |
| 503 only on the coach API after sign-in | The optional coach is deliberately disabled in this rehearsal. |
| 401 before sign-in | The password gate is working. |
| Checkout absent or progress missing | Check the hostname, edition and browser profile. Test purchases are local to the tab. |
| Microphone unavailable | Use the HTTPS URL in Safari, check website microphone permission, and close other recording apps. Check input selection and recalibrate for the room. |

**Codex** — Remove all secrets from any copied logs.

> Diagnose my Cloudflare Pages rehearsal. The build command is npm run build:preview and the output is dist/preview. The first failing line or HTTP status is [redacted detail]. Check the repo and explain the smallest correction, where I should make it and how to verify it. Ask for no credentials.

## Before accepting money or opening to the public

Treat a successful rehearsal as a chance to observe the learner journey. It establishes neither commercial rights nor secure subscriptions. Keep live billing separate.

1. **Rights and privacy.** The current inventory has 241 pending file reviews. Check [the register](rights.csv), including editions, samples, images and dependencies. Keep evidence for each approval and run `npm run build:public`. Decide who should have access to the existing public GitHub test site before charging for the same features. Review privacy, terms, support and deletion.
2. **Accounts and billing.** Give each learner a sign-in. Store subscription status on the server. Use a payment sandbox and verify signed notifications from the provider. Test upgrades, cancellation, renewal, failed payments, restoration and existing imports. Enforce paid operations on the server.
3. **AI, accuracy and cost.** Review the combined listener’s distribution rights and page performance separately. For an AI pilot, add per-user limits and a spend ceiling before enabling keys. Keep audio local and require consent per import for the numeric bar summaries. Measure time to first playable lesson and typical and slow coach responses on real devices. Network proximity helps only part of that delay.
4. **Scale.** For a public service, let the network serve public assets directly and run Workers for authenticated services. Review usage and error reporting, test backups and recovery, and use a separate public environment with separate secrets. Keep the private rehearsal available for safe testing.

**Codex**

> Audit Piano Practice for a small paid beta. Compare the private preview to a public release. Prioritise rights, privacy, accounts, payment sandbox and signed webhooks, server-side access, the combined listener, AI consent, latency and budget limits. Give me a costed sequence with acceptance checks. Keep billing and AI spending off and do not publish.

## References

[Cloudflare Pages Git integration](https://developers.cloudflare.com/pages/get-started/git-integration/) · [Build settings](https://developers.cloudflare.com/pages/configuration/build-configuration/) · [Node and install controls](https://developers.cloudflare.com/pages/configuration/build-image/) · [Branch controls](https://developers.cloudflare.com/pages/configuration/branch-build-controls/) · [Secrets](https://developers.cloudflare.com/pages/functions/bindings/#secrets) · [Routing and fail closed](https://developers.cloudflare.com/pages/functions/routing/) · [Deploy hooks](https://developers.cloudflare.com/pages/configuration/deploy-hooks/) · [Rollbacks](https://developers.cloudflare.com/pages/configuration/rollbacks/) · [Project beta plan](beta.md) · [Coach design](coach-architecture.md)
