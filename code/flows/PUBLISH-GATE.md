# Publish gate

Nothing reaches YouTube unless flows/publish-gate.mjs says ok. The flow runtime is
flows/yt-publish-flow.mjs. The n8n workflow in flows/n8n/yt-workflow-v5-gate.json runs the
same checks inside its gate node and its verify node, with the module inlined.

## Checks made at run time

1. Channel: channels?part=snippet&mine=true on the authenticated session, compared to the flag.
   Block codes CHANNEL_MISMATCH and CHANNEL_UNREADABLE.
2. Platform: the row's platform against the flag. PLATFORM_MISMATCH.
3. Template version: TEMPLATE_VERSION in the module against the flag. TEMPLATE_MISMATCH.
4. Duplicates: one idempotency key per sheet row, kept in /tmp/upload-ledger.json.
   DUPLICATE_UPLOAD. The key is written before the upload call, so a crash cannot double post.
5. Privacy: status.privacyStatus must be set explicitly, then read back with videos?part=status.
   PRIVACY_NOT_SET, PRIVACY_MISMATCH, UPLOAD_UNVERIFIED.
6. Token age: obtainedAt plus 7 days. TOKEN_INVALID.

Every block returns a reason and stops. An unreadable answer is a block, never a pass.

## Platform facts behind the design

Google OAuth docs: a project whose publishing status is Testing gets a refresh token that expires
in 7 days unless the only scopes are name, email and profile. Ours are Sheets and YouTube, so the
connection is not durable and the gate fails loudly instead of going quiet after a week.

YouTube Data API revision history, 2 November 2026: uploads from unverified API projects are no
longer forced to private, and an omitted status.privacyStatus now defaults to public. The first
authorised test sets private explicitly and the flow reads the status back to confirm it.

## Flag file

/tmp/publish-approval.json, written only when he approves one specific video.
Shape: flows/publish-approval.example.json.

## Tests

node --test flows/publish-gate.test.mjs flows/yt-publish-flow.test.mjs
