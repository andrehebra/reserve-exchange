# Reserve Trade Planner

This is a static, browser-only site. It stores your selected reserve days and pasted pool snapshots in the browser's local storage; it does not send the data anywhere.

## Publish with GitHub Pages

1. Create an empty GitHub repository (for example, `reserve-trade-planner`).
2. Upload the website files in this folder (`index.html`, `styles.css`, `app.js`, and `line-planner.js`) to the repository root.
3. In the repository, open **Settings → Pages**.
4. Under **Build and deployment**, select **Deploy from a branch**, choose `main`, select `/ (root)`, and save.
5. GitHub will show the site URL after it finishes deploying.

## How to use it

1. Choose **This month** or **Next month**.
2. Choose **Edit reserve days**, then click each day you are assigned reserve.
3. Paste the reserve-pool table and select **Use this pool**. Partial-month tables are supported.
4. Choose **Plan a trade** and click a blue reserve day. Eligible target days appear green when their End Result is strictly more negative.
5. For days you want protected, choose **Pick days off** and click them. If a protected day is also a reserve day, the helper suggests the toughest eligible replacement date.

Always verify final eligibility in the company system before submitting a trade.

## Line pickup planner

Import an ICS file using the schedule control. Your awarded pairings appear in orange above the available pairings on the same calendar. Hover or focus on a bar for report and release details, and use the month buttons to see pairings spanning months. Then paste the open-time list and select Show pairings. Choose a base and other filters, enter your hourly pay, and rank by estimated pay or pay per block hour. The optional cash-offer setting uses explicit dollar amounts in comments; read each posting to confirm its terms. Incentives of 150% and 200% are calculated at 1.5 and 2 times credit, respectively.

The calendar import stores timed events locally and ignores all-day entries. Times are compared as floating local times. Schedule checks flag overlapping events and less than 10 hours between pairing boundaries; they do not establish full Part 117 compliance, the 30-in-168 rest requirement, or rolling 672-hour flight limits. Adjacent-month history, duty details and other facts may be needed; verify every pickup with scheduling.
