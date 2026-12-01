# Order log in Google Sheets: setup

Every checkout, preorder and custom request on the site also lands in a Google Sheet you own:

- one tab each for **Orders**, **Preorders** and **Custom requests**, newest at the bottom;
- a **Status** dropdown on every row: New, Confirmed, Paid, Delivered, Cancelled;
- an **INVOICE PDF** for each order, saved in a Drive folder and linked in the row;
- an **email** to you for each new entry, with the PDF attached for orders;
- an optional **daily summary** email at 8pm Lagos time, sent only on days something came in.

WhatsApp is still the order channel. The site opens WhatsApp whether or not this works, so the Sheet is a record you can track and search, not a second checkout.

The site sends nothing anywhere until you finish step 5. Until then it only prints `[leads preview]` in the browser console.

## What you need

- a Google account (the one that should own the Sheet and get the emails);
- about 10 minutes.

## 1. Make the Sheet

1. Go to [sheets.new](https://sheets.new) and name it, for example "Mike's Sneaks orders".
2. Open **Extensions → Apps Script**.
3. Delete everything in `Code.gs` there, paste in the whole of `docs/leads/Code.gs` from this project, and save (Ctrl+S).

## 2. Fill in CONFIG

At the top of the script:

```js
const CONFIG = {
  TOKEN: 'change-me-to-a-long-random-string',
  OWNER_EMAIL: '',
  ...
```

- **TOKEN:** replace it with your own long random string, for example from [an online password generator](https://www.random.org/strings/) (20+ letters and numbers). You'll put the same string in the website.
- **OWNER_EMAIL:** where emails go. Leave it empty to use the Google account that owns the Sheet.
- **SEND_EMAILS**, **SAVE_PDFS:** set either to `false` to turn it off.
- **DAILY_SUMMARY_HOUR:** `20` is 8pm Lagos time. Set `-1` for no daily email.

Save again.

## 3. Run setup once

1. In the toolbar's function dropdown, choose **setup** and press **Run**.
2. Google asks for permissions. Choose your account. Then click **Advanced → Go to (project name) (unsafe)** → **Allow**. ("Unsafe" only means Google hasn't reviewed a script you wrote yourself.)
3. Back in the Sheet you'll see the three tabs. In Drive there's now a folder called "Mike's Sneaks invoices".
4. Optional: choose **testEmail** and Run, to check where emails arrive.

## 4. Publish it as a web app

1. Click **Deploy → New deployment**.
2. Click the gear next to "Select type" and choose **Web app**.
3. Set:
   - **Execute as:** Me
   - **Who has access:** Anyone

   "Anyone" is needed because customers aren't signed in to your Google account. They can only add rows that carry your token. They can't read the Sheet.
4. Click **Deploy** and copy the **Web app URL**. It ends in `/exec`.
5. Paste that URL into a browser tab. You should see `Mike's Sneaks leads: OK`.

## 5. Connect the website

In `src/data/site.json`:

```json
"leads": {
  "url": "https://script.google.com/macros/s/AKfy.../exec",
  "token": "the same string as TOKEN in Code.gs"
}
```

Then rebuild and deploy the site (`npm run build`, or push to Netlify).

## 6. Test it end to end

1. In Apps Script, choose **testOrder** and Run. A test row, a PDF and an email should appear. Delete the row afterwards.
2. On the live site, add a pair to the bag and check out. WhatsApp opens; you don't have to send the message. The order still appears in the Sheet within a few seconds.
3. Try a preorder and a custom request the same way.

## Changing the script later

When you change `Code.gs`, the live web app keeps running the old version until you publish the change:

**Deploy → Manage deployments → ✏️ (edit) → Version: New version → Deploy.**

The URL stays the same, so nothing on the site needs to change.

## Good to know

- **The token isn't a password.** It sits in the site's public code. It stops random bots and typos, not a determined person. The worst anyone can do with it is add junk rows, which you can delete. To change it, update both `Code.gs` (and publish a new version) and `site.json`.
- **Duplicates:** if a customer taps "Send again", the same ref arrives twice. Only the first is kept.
- **Spreadsheet formulas:** anything a customer types that starts with `=`, `+`, `-` or `@` is stored as plain text, so it can't run as a formula in your Sheet.
- **Limits:** Gmail accounts can send about 100 emails a day from scripts. That's plenty for a shop, and rows are still saved if the email limit is hit.
- **PDF into WhatsApp:** the website can't attach a PDF to the WhatsApp message (`wa.me` links carry text only). Forward it from the email if a customer wants it. Sending it automatically would need the paid WhatsApp Business API.
- **Nothing showing up?**
  - Open the `/exec` URL and check it says OK.
  - Check `leads.url` and `leads.token` in `site.json` match, and that you rebuilt the site.
  - In Apps Script, open **Executions** (left sidebar) to see each request and any error.
  - After editing `Code.gs`, publish a **new version** (above).

## Testing the script without Google

`npm test` runs `test/leads.test.mjs`, which loads `Code.gs` into fake Google services and checks:

- rows for each tab;
- the invoice PDF and the emails;
- duplicate refs;
- the token and bad input;
- the formula guard;
- the daily summary.

That proves the script's logic, not Google itself, so still do step 6 once.