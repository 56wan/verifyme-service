# VerifyMe service

Separate third-party-style approval service for the CommUnity Pay vault
(../community-pay-api). Demo only, fake money.

## Stack
Node.js + Express, jsonwebtoken (ES256). In-memory request store (Map).

## Run
- npm run dev (port 5000). Needs .env (see .env.example) and keys/private.pem + keys/public.pem.
- Generate keys: see the one-line node crypto command in project history, or use openssl ecparam P-256.

## How it works
1. Vault submits a withdrawal request (x-service-key header).
2. Reviewer lists pending requests and approves or rejects (x-reviewer-key header).
3. On approval VerifyMe signs a 10-minute ES256 token (iss verifyme, aud community-pay-vault,
   sub = user id, claims rid/amt/reason, unique jti).
4. Only the vault (service key) can collect the token. The reviewer never sees it.

## Design decisions (do not undo without asking)
- Two different secrets: VAULT_SERVICE_KEY and REVIEWER_KEY. Never share them with each other's holder.
- keys/private.pem stays in this project only and is gitignored. The vault gets only public.pem.
- Key comparisons use timingSafeEqual.

## Gotchas
- Requests live in memory: restarting VerifyMe loses pending and approved requests.
- Do not source this .env in the terminal that runs the vault (dotenv will not override shell variables).
- Never commit .env or keys/private.pem.

## Next up
1. Persist requests (small SQLite or Postgres table) so restarts do not lose them.
2. A simple reviewer web page instead of curl.
3. Audit log of approvals/rejections and who reviewed.
4. Multiple reviewers (community members) and a rule like 2 approvals above an amount.
5. Token lifetime and key rotation plan.

## Working style (owner preference)
Plain language, concise. Explain what a command does before running it.
Owner learns by doing. Keep secrets out of output.
