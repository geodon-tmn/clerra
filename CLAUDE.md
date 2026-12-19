# Clerra

Clerra turns photos and files of receipts and supplier bills into checked bookkeeping entries for small and medium-sized businesses in Barbados. Owners send documents on WhatsApp or upload them; AI reads every line, a person checks it, and the business gets import files for QuickBooks Online, QuickBooks Desktop, Zoho Books, or a CSV/Excel ledger. Clerra sits in front of the client's existing books and bookkeeper. It does not replace them.

## Source documents (read these before planning work)

- Release 1 solution requirements (requirement IDs, data model, test plan, build order): https://claude.ai/artifact/FtVyQATxwpcxDzbF7FVPby
- Workflow and interface spec: https://claude.ai/artifact/SDeYbsEwJWCvWu8CHK8k5R
- Website and customer app mockups: https://claude.ai/artifact/8txcShn21vM9YJLQYricEC

Every change maps to a requirement ID (CAP, EXT, LIN, VAL, REV, POR, EXP, NTF, ADM, SUP, WEB, AUD, NFR). Start commit messages with it, e.g. `EXT-03: retry once on invalid JSON`.

## Current stage: extraction lab (build order step 2, done first)

We are proving extraction accuracy before building the app around it. The target is at least 90% of test documents with supplier, date and total right before human review.

- `/lab` page: upload a receipt, pick one or more models, see fields and line items beside the image, correct them, save the corrections as the answer key.
- `npm run scorecard`: runs every document in `test-data/receipts/` through each configured model and scores it against `test-data/answers/`.

## Stack

- Next.js (App Router) + TypeScript, run on Replit from this GitHub repo.
- Zod schemas shared by the extraction parser and API routes.
- Model adapters in `lib/extract/providers/` (Anthropic, OpenAI, Google). Model names come from environment variables, never hard-coded in calls.
- Vitest for unit tests. Run `npm test` and `npm run typecheck` before every commit.
- Later milestones add PostgreSQL (Drizzle), Replit Object Storage, pg-boss jobs and Auth.js, as the requirements doc lays out.

## Rules

- Every screen works on phone, tablet and desktop. Design for the phone first, then use the extra room on wider screens (more columns, a top bar instead of bottom tabs). Check each new screen at 390px, 820px and 1440px wide.

- Secrets only in Replit Secrets or a local `.env` file. Never commit keys.
- Real receipts and answer keys stay out of git: `test-data/receipts/` and `test-data/answers/` are gitignored. Only the fictional samples in `test-data/samples/` are committed.
- Every extraction stores the raw model response, the model name and the prompt version (EXT-05). Bump `PROMPT_VERSION` in `lib/extract/prompt.ts` whenever the prompt changes.
- Never overwrite an original file or an original extraction (AUD-02).
- Amounts are numbers rounded to 2 decimals; dates are ISO `YYYY-MM-DD` internally and DD/MM/YYYY in Barbados-facing exports.
- Standard VAT rate is 17.5%, held in settings, not scattered through code.
- Work on a branch per milestone, open a pull request, and merge to `main` only after it is tested in Replit.
