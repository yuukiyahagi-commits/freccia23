# Owner-only invoice workflow (v7)

## Migration
1. Before changing the existing production page, export the approved trainer settings JSON in the old admin settings screen. Export historical individual monthly inputs separately if they need to be retained. Store exports in an access-controlled owner-only location, never in GitHub. Old exports may contain retired login credentials; remove the `password` field from each trainer record before transferring the master to a new environment.
2. Download `freccia_invoice_4.html` from this branch and open it in the owner's controlled local browser (file URL or loopback HTTP). The app refuses normal public HTTPS URLs. This is not server-side authentication; OS/browser access must be restricted. Use a trusted environment and review third-party script dependencies before processing sensitive data. Browser-local settings do not automatically transfer between different origins, files or Work environments.
3. Import the approved settings JSON from Settings. Review rates, trainer identifiers, withholding setting, invoice registration, transport and contact details against the approved source. The new code deliberately has no personal default master. Do not use missing or guessed rates. The historical period rules in the original calculation are retained.
4. Run the existing self-tests in the actual browser and verify the three archived November invoices against the migrated master. Verify actual PDF creation, filenames, page layout and download behavior before production. Keep the previous version intact until this is done.

## Effective-dated rates

Optionally add a `rateHistory` array to a trainer in the private settings JSON. Each entry must contain a unique `effectiveFrom` value in `YYYY-MM` format, all ten rate fields from the trainer settings, and an explicit Boolean `withholding`. Use the full approved rate snapshot every time a rate changes. The latest entry at or before the invoice month takes precedence. Months before the first entry and trainers without rate history use the original calculation rules.

Manage dated changes in the private settings JSON. The existing settings form edits the legacy base rates and preserves the dated history. A dated entry applies to both the monthly calculations and the batch preview. Keep contract dates and confirmed delivery addresses in the same private master and check them upstream when constructing the expected contractor list.

## Work input contract
Work obtains reservation CSV from SALONBOARD via authorized access, and the attendance sheet via its authorized connector. Work resolves discrepancies, checks all expected contractors, independently computes totals, and creates a JSON file with this shape. The example is entirely fictitious. Quantities, target year and month at the batch level, CSV counts, and expected totals must be JSON numbers. Zero quantities must be explicit.

```json
{
  "year": 2027,
  "month": 1,
  "expectedTrainerIds": ["DEMO"],
  "records": [
    {
      "trainerId": "DEMO",
      "targetYear": 2027,
      "targetMonth": 1,
      "s45": 0, "s60": 0, "s75": 0, "p45": 0, "p60": 0,
      "cs": 0, "cf": 0, "gr": 0,
      "trainingHours": 0, "trainDays": 0,
      "commitFee": 0, "specialFee": 0,
      "csvCounts": {"s45": 0, "s60": 0, "s75": 0, "p45": 0, "p60": 0},
      "adjustmentReason": "",
      "note": "",
      "invoiceDate": "2027-02-01",
      "expectedTotal": 0
    }
  ]
}
```

Use the exact approved IDs; exclude the representative. `trainDays` represents the existing invoice's one-way transport count, not automatically the number of attendance days. All five session counts must match the source CSV or have a verified adjustment reason. Do not use the attendance sheet's stale calculated amounts. `expectedTotal` must be independently calculated using the approved effective rates and existing calculation convention. Batch validation is not a substitute for upstream data verification or tax advice.

### Review bonus inputs (`gr`)

Use the target month's attendance sheet `口コミ獲得` column for new batches. Sum recorded counts once per trainer; do not add a second count from a review list or from the previous month's invoice. Blank rows with no bonus entry are not evidence that the month's total is zero: use `gr: 0` only after the month is closed and zero is confirmed. If entries are missing or the total is unconfirmed, leave that trainer's amount provisional and stop before final PDF delivery or sending.

For historical reconstructions only, use an owner-confirmed correction where the original attendance entry was omitted. Record its source, target month, trainer, and count in the private reconciliation record. Never carry it forward or count it twice if the original sheet has since been corrected. Keep private reconciliation data out of GitHub.

Import this file on the admin screen. Verify preview totals, then generate the PDFs. The application requests individual file downloads; confirm that every real file exists and is correct before sending or saving. It does not send emails, upload to Drive, make payments, or persist a batch send ledger. Work must handle those separate authorized operations, checking duplicate sends and destination folders, and stopping on any unverified condition.

## Deployment boundary
The branch is a migration candidate, not a replacement of the live main page. Historical public commits and other public files may still contain old personal data or credentials; remove exposure through repository/hosting access changes and credential rotation. Do not commit real master JSON, attendance data, invoices, or credentials to a public or shared repository.
