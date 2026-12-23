Optional accounts and sync: what is uploaded, how it behaves, and the Supabase settings the owner must set.

# Accounts and sync

Green Room works without an account. Signing in on the **Account** screen copies sessions between devices, browser or Windows.

## What is uploaded

| Uploaded | Stays on the device |
|---|---|
| Topics, plan lines, research notes | Video and audio recordings |
| Ratings, red flags and review notes | Waveforms, transcripts and speech measurements |
| Focus notes, marks and durations | Device names and settings |

Sessions made with the old 2.0 checklist are not synced.

## Behaviour

- Sync runs on sign-in, when you move between screens, when the window regains focus, and on **Sync now**.
- If the same session was changed on two devices before either synced, the copy on the device that syncs next wins.
- Deleting a session removes it from your other devices too. On Windows the recording goes to the Recycle Bin; in a browser it is gone.
- A session recorded elsewhere appears without its recording.
- **Delete synced copy** removes your sessions from the server and signs you out. Local data stays. It does not delete the sign-in account itself.
- In the Windows app, Google sign-in opens your default browser and returns the result to the app on your own computer. Email sign-in works there too.
- Without a connection everything keeps working on the device, and changes sync when you are back online.

## Server

One table, `public.sessions`, keyed by user and session id. Row-level security limits every read and write to the signed-in owner, and signed-out requests have no access. The publishable key in `src/lib/cloud/client.ts` is meant to be public.

## Owner setup in the Supabase dashboard

1. **Authentication → URL configuration**: set the Site URL to the website's address and add `<address>/app/account` as a redirect URL. For the Windows app, also add `http://127.0.0.1:47623/callback`. The live site is `https://greenroom-practice.vercel.app`.
2. **Authentication → Providers → Email**: turn **Confirm email** off, or connect your own SMTP service. The built-in email only delivers to members of the Supabase organization.
3. **Google (optional)**: create an OAuth client in Google Cloud with the redirect URI shown on Supabase's Google provider page, then paste the client ID and secret there. The button appears by itself.
4. Password reset is not built.

Free Supabase projects pause after a week without activity; sync fails until the project is restored.
