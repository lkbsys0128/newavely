# Google Identity Services sign-in (opt-in)

Newavely keeps the existing Supabase project, Google provider/identity, browser SSR cookie
adapter, account registration gate, roles, and membership data. GIS replaces only the
user-facing OAuth entry flow when explicitly enabled. Existing OAuth remains the fallback.

## Configure before enabling

1. In the **existing** [Google Auth Platform project](https://console.cloud.google.com/auth/clients),
   use the Web application OAuth client already configured in Supabase Authentication → Providers → Google.
   Do not rotate, disclose, or copy the client secret into any frontend environment variable.
2. Keep the existing Supabase authorized redirect URI (as shown in the provider dashboard).
   Add the exact calling HTTPS origin in Authorized JavaScript origins
   (production: https://newavely.com; add www only if actually used).
   For a Preview test, register one stable approved preview origin; do not add wildcard origins.
3. In [Branding](https://console.cloud.google.com/auth/branding), configure the accurate
   app name (Newavely), logo, monitored support email, homepage, real public privacy policy,
   and owned authorized domain. Verify the domain and submit brand verification if required.
   Do not publish placeholder links or policies. The operator must review and approve actual
   data practices and privacy disclosures before submission.
4. In the corresponding Vercel environment set the public Web OAuth client ID as
   `NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID` and rebuild. This ID is not a secret.
   Leave it empty for all other environments, especially the isolated role lab. Do
   not copy production OAuth settings into a role-lab environment. For testing with a
   separate Supabase project, use that project's configured OAuth client instead.
5. The existing Supabase site URL, redirect URL allowlist, Google provider and nonce
   verification must remain intact. Do not enable Skip nonce check.

## Implementation

The shared GoogleSignIn component loads the official Google library only when a
syntactically valid Web OAuth client ID was explicitly provided. The library is
initialized once per document, using a random 256-bit nonce hashed for Google and
the original nonce passed to Supabase `signInWithIdToken`. Each rendered button has
its own state so a credential is accepted only for its initiating surface; a
credential delivery consumes the nonce and retires the buttons. There is no
One Tap prompt, auto-select, server-side credential endpoint, new storage,
or custom token validation. The existing browser Supabase client writes its
existing SSR session cookies, then navigates to the allowlisted return path.
A cancellation before delivery permits a retry with the still-unused nonce; after
delivery, a fresh page load is necessary for a new GIS attempt. The existing OAuth
button is always available (secondary when GIS is ready).
No identity linking, member creation, schema, RLS, role changes, or token logging is added.

Google controls consent/chooser UI; depending on branding, browser, account, and
FedCM support the visible name/domain and number of steps may differ. Test the
actual screen, not just the rendered button. Where browser policy, script
blocking, a popup failure, or an exchange error prevents GIS, use existing OAuth.
For an isolated Preview browser test, set `NEXT_PUBLIC_GOOGLE_FEDCM_BUTTON=false`
on the specific Preview branch and rebuild to use Google's popup without FedCM.
Clear that variable and rebuild to restore the default FedCM flow.
If security headers are later introduced, consult current Google GIS CSP/COOP
guidance; do not weaken global policies unnecessarily.

## Preview acceptance (do not use real congregation accounts without permission)

- With the env unset, all guest surfaces retain the existing Google OAuth button.
- Register the Preview origin; with the env set, check official Google button
  and fallback, Korean/English, narrow mobile, dark/light, Chrome/FedCM and Safari.
- Using approved test identities, compare the same Supabase user UUID and Google
  provider ID before/after old and new sign-in. Verify no duplicate user or member.
- Check existing member, pending unlinked member, and first-login account:
  existing session/roles and member data preserved; new/pending accounts must
  remain subject to existing member-link approval and access restrictions.
- Check an existing signed-in session remains valid after deploy; GIS login from
  home, space, prayer#notes, bulletin notes and community deep links restores the
  correct destination. Malformed/external return paths still resolve to home.
- Verify button callback failure, blocked GIS script, canceled popup, logout/login,
  reload and server-side route authorization. No tokens/cookies in logs.
- Inspect the actual Google chooser and consent branding. If Newavely does not
  display, resolve Google branding/origin configuration before considering rollout.
- Run repository lint, typecheck, tests and build. Obtain explicit approval
  for production enabling after preview validation. No production deployment is
  necessary to keep the current user experience.

Rollback: remove `NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID` from that deployment
environment and redeploy, or revert the code change. Existing OAuth remains;
do not delete users, identities, or Google callback URLs.

Official docs:
- https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid
- https://developers.google.com/identity/gsi/web/reference/js-reference
- https://supabase.com/docs/guides/auth/social-sign-in/auth-google
