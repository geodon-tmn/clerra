# Clerra

Snap the receipt. We'll get it into your books.

Clerra reads receipts and supplier bills sent on WhatsApp or uploaded, has a person check them, and produces import files for QuickBooks Online, QuickBooks Desktop, Zoho Books or a CSV/Excel ledger. See `CLAUDE.md` for the project brief and links to the requirements.

## Current stage: extraction lab

Before building the app, we measure how accurately each AI model reads real Barbados receipts.

- **`/lab`**: upload a receipt, run it through one or more models, see the fields and line items beside the image, correct them, and save the corrections as the answer key.
- **`npm run scorecard`**: runs every saved test receipt through each model and reports accuracy by field, handwritten-bill accuracy, time and cost per document.

## Set up on Replit

1. In Replit, choose **Create Repl → Import from GitHub** and pick `geodon-tmn/clerra`.
2. Open **Secrets** (the padlock) and add, for each model you want to compare, its key and model name. The names are listed in `.env.example`:
   - `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`
   - `OPENAI_API_KEY`, `OPENAI_MODEL`
   - `GEMINI_API_KEY`, `GEMINI_MODEL`
   - Optional: `*_PRICE_INPUT` and `*_PRICE_OUTPUT` in USD per million tokens, copied from each provider's pricing page, to see cost per document.
3. Press **Run**. Open the web view and go to `/lab`.

A model appears in the lab only when both its key and model name are set.

To check your keys, run `npm run check-keys` in the Shell. It makes one tiny request per model and says whether the key and model name work, without printing the keys.

## Sign-in, admin portal and customer app (milestone 1)

1. In Replit, open **Tools → Database** and create a PostgreSQL database. Replit adds `DATABASE_URL` to Secrets for you. Without it, the app uses a built-in database in `data/pglite` (fine for trying things out, not for real clients).
2. Add the Secrets `ADMIN_EMAIL` (your email) and `ADMIN_SETUP_CODE` (a long phrase only you know, at least 8 characters). Sign in with that email and the phrase, then choose your password. If you ever forget it, the phrase lets you choose a new one.
3. Restart the app and open `/signin`. Enter your email.
4. People sign in with email and password. Enrol each person under **Businesses → People**, press **Setup code**, and send them the code (WhatsApp or phone). They sign in with their email and the code, then choose a password. If they forget it, press **Reset password** and send the new code. Email sign-in links are optional: they're offered only when `RESEND_API_KEY`, `EMAIL_FROM` and `APP_URL` are set.
5. In **Admin → Enrol a business**, work through the six steps: details, people, suppliers, chart of accounts, tax codes, finish. Suppliers and accounts can be uploaded as the CSV exported from QuickBooks or Zoho, or pasted one per line.
6. Owners and staff you add sign in the same way and land on the customer app at `/app`. They can't see the admin portal, the lab or other businesses.

## Website (milestone 6)

- The home page is at `/`, with privacy and terms at `/privacy` and `/terms`. Both legal pages are marked as drafts until their wording is confirmed.
- The sign-up form saves each request under **Admin → Sign-ups** and emails `ADMIN_EMAIL` (or prints the alert in the Console until email is set up). From a request, **Enrol this business** fills in the business and adds the contact as owner.
- Set `WHATSAPP_NUMBER` (with country code) in Secrets to show the WhatsApp chat button.

## Uploads (milestone 3, first part)

- Owners and staff send receipts from **Home** in the customer app: drag and drop on a computer, or the camera and file picker on a phone. Several files at once, up to 20 MB each: photos (JPG, PNG, HEIC), PDFs, and CSV or Excel (.xlsx) invoices.
- Each original is stored unchanged with its SHA-256. Each document is read in the background by the model in `EXTRACTION_PROVIDER` (default: Anthropic), every run is saved, and the checks and duplicate flags are applied. Staff see documents under **Admin → Businesses → Documents**.
- **Where files are stored:** without `OBJECT_STORAGE_BUCKET_ID` they go to `data/files` on the server's disk, which is fine for testing. Before real clients, create a bucket in Replit's **Object Storage** tool and put its ID in Secrets as `OBJECT_STORAGE_BUCKET_ID`.
- Old `.xls` spreadsheets need saving as `.xlsx` first.

## Using the lab

1. Try the fictional sample first: `test-data/samples/island-produce.png`. Its correct answer is in `test-data/samples/island-produce.json`.
2. Upload a real receipt or bill (JPG, PNG, WebP, HEIC or PDF, up to 20 MB), tick the models to compare, and press **Read receipt**.
3. The comparison table shows what each model read, how long it took and what it cost. Press **Show** to see a model's reading in detail.
4. Fields read with low confidence are orange. Correct anything wrong, including line items and their VAT codes, then press **Save as answer key**. The receipt and its answer join the test set.

Real receipts and answers are saved in `test-data/receipts/` and `test-data/answers/`. They are **not** committed to GitHub, so they stay in your Replit workspace only.

## Running the scorecard

In the Replit **Shell**:

```
npm run scorecard
npm run scorecard -- --providers anthropic,openai
npm run scorecard -- --limit 10
```

It prints a summary and saves a full report in `reports/`, including a list of every miss. Our target is **90%** of documents with supplier, date and total all right before human review.

## Sharing results with Claude

After testing in the lab, run this in the Shell. It makes no new model calls:

```
npm run share
```

It lists each model's latest reading of every saved document: a summary, then every miss with what was read and the correct value. Images and file names are left out; documents are named by a short ID. The report is saved in `reports/share-<date>.md`. Attach or paste it into the chat so Claude can adjust the prompt and checks.

`npm run scorecard -- --share` does the same after a fresh scorecard run.

## Changing the prompt

The prompt is in `lib/extract/prompt.ts`. Bump `PROMPT_VERSION` with every change, then rerun the scorecard to compare versions. Every run records the model and prompt version it used.

## Development

```
npm install
npm run dev        # http://localhost:3000
npm test           # unit tests
npm run typecheck
```
