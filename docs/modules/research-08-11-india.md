# Indian rules behind modules 08–11 (research notes, 30 Dec 2026)

Desk research for the onboarding, assets, travel and expense, and exit specs. Most sources are law-firm notes,
government press releases and payroll vendors. **None of this is legal advice.** Items marked **Verify** must be
confirmed by the company's counsel or accountant before the module goes live, in the same way module 06's statutory
values were.

## Labour Codes (in force 21 Nov 2025)
- **Appointment letter:** OSH Code s.6(1)(f). Every employee must get one on joining, and existing employees
  within 3 months. **Verify:** the prescribed format under the central/state OSH rules.
  [PIB factsheet](https://pib.gov.in/FactsheetDetails.aspx?Id=150475),
  [AAP Tax Law](https://aaptaxlaw.com/labour-codes/appointment-letter-mandatory-labour-codes.html)
- **Final wages:** Code on Wages s.17(2). Wages must be paid within 2 working days of removal, dismissal,
  retrenchment or resignation. Practitioners read it as covering wages, not every F&F item; s.17(3) and state
  rules may differ. [PIB](https://labour.gov.in/sites/default/files/pib2192463.pdf),
  [LiveLaw](https://www.livelaw.in/articles/two-working-days-code-wages-employee-final-settlement-552780),
  [Legal 500](https://www.legal500.com/intelligence/india/employment-and-hr/code-on-wages-2019)
- **Deductions:** Code on Wages s.18 and s.21.
  - Only authorised deductions are allowed.
  - Loss or damage is recoverable only for goods expressly entrusted to the employee, and never above the actual
    loss.
  - The employee must get a chance to explain first.
  - Total deductions are capped at 50% of wages in a wage period.
  - **Verify:** how the cap applies to an F&F payment.
  [Taxmann](https://www.taxmann.com/post/blog/deductions-from-wages-code-on-wages-50-percent-limit),
  [AAP Tax Law s.18](https://aaptaxlaw.com/code-on-wages-2019/section-18-deductions-which-may-be-made-from-wages-code-on-wages-2019.html),
  [India Code text](https://www.indiacode.nic.in/bitstream/123456789/15793/1/aA2019-29.pdf)
- **Gratuity:** Code on Social Security s.53.
  - Formula: 15/26 × last wages × completed years.
  - Eligible after 5 years; after 1 year for fixed-term employees.
  - Ceiling ₹20 lakh. Payable within 30 days.
  - **Verify:** rounding of the final part-year.
  [PIB factsheet](https://pib.gov.in/FactsheetDetails.aspx?Id=150473),
  [Taxmann](https://www.taxmann.com/post/blog/analysis-gratuity-under-code-on-social-security/)
- **Leave:** OSH Code s.32.
  - Up to 30 days carry forward; the excess can be encashed.
  - It applies to "workers", not to managerial or supervisory staff.
  - **Verify:** encashment on exit under company policy and state rules.
  [People Matters](https://www.peoplematters.in/news/strategic-hr/leave-carry-forward-and-encashment-rules-set-for-nationwide-standardisation-49221),
  [Legal 500 OSH](https://www.legal500.com/intelligence/india/employment-and-hr/the-oshwc-code)

## Joining documents and identity
- **Joining kit:** EPF Form 11 (declaration), Form 2 (PF/EPS nomination), Form F (gratuity nomination), and ESIC
  registration and family declaration where wages are ≤ ₹21,000. KYC is PAN, Aadhaar and bank.
  [Zoho](https://www.zoho.com/people/hrknowledgehive/top-9-onboarding-documents-required-in-india.html)
- **Aadhaar:** store only masked copies (first 8 digits hidden). Digitally stored Aadhaar numbers may require an
  Aadhaar Data Vault. Hence only `aadhaar_last4` is kept.
  [UIDAI regulations](https://uidai.gov.in/en/legal-framework/regulations.html),
  Khaitan & Co ERGO note on Aadhaar Data Vaults (10 Dec 2025)
- **Background checks under the DPDP Act:** they are allowed. Employment is a lawful ground for processing, but
  pre-employment checks are unclear, so take specific consent. The employer stays responsible for the vendor.
  [IBA](https://www.ibanet.org/Prospective-employee-background-checks),
  [KS&K](https://ksandk.com/data-protection-and-data-privacy/employee-background-verification-dpdp-act/),
  [Mondaq](https://www.mondaq.com/india/data-protection/1755320/is-consent-required-to-process-employees-personal-data-under-the-dpdp-act)
- **DPDP Rules 2025** (notified 13 Nov 2025): notice, consent, security, erasure and breach duties apply from
  13 May 2027. [Fisher Phillips](https://www.fisherphillips.com/en/news-insights/indias-new-data-privacy-rules-are-here)

## Tax (Income-tax Act 2025 and Rules 2026 apply from 1 April 2026)
- The new Act renumbers the sections. **Verify** each "taxable" flag in the app with the accountant.
  [CBDT press release](https://www.incometaxindia.gov.in/documents/d/guest/press-release-income-tax-act-2025-comes-into-force-from-01-april-2026-pdf),
  [EY alert](https://www.ey.com/en_in/technical/alerts-hub/2026/03/key-changes-under-the-income-tax-rules-2026)
- **Official travel, tour DA and local conveyance:** exempt up to actual cost with bills, under both regimes.
  Personal reimbursements are taxable perquisites.
  [Mynd](https://www.myndsolution.com/best-practices/handling-employee-reimbursements-in-payroll-processing-in-india/),
  [Business Today](https://www.businesstoday.in/amp/personal-finance/tax/story/section-1014i-under-new-tax-regime-wrong-claims-can-trigger-income-tax-notices-warns-tax-expert-546663-2026-08-02)
- **Assets:** laptops and computers are excluded from the movable-asset perquisite. Other movable assets were
  valued at 10% a year of cost under the old Rule 3(7)(vii).
  [Income Tax Dept](https://www.incometaxindia.gov.in/w/perquisites),
  [Taxmann](https://www.taxmann.com/post/blog/perquisites-income-tax-act-2025)
- **Leave encashment:** on resignation it is taxable. The ₹25 lakh exemption applies on retirement only.
  [Zoho F&F](https://www.zoho.com/in/payroll/academy/payroll-administration/fnf.html)

## GST on employee expenses
- Input credit is available only with a tax invoice in the company's name and GSTIN, often a state-specific GSTIN
  for hotels. Food is blocked under s.17(5).
  - **Verify:** hotel credit. Sources disagree.
  [GSTZen](https://gstzen.in/a/how-employee-reimbursements-are-treated-under-gst.html),
  [MakeMyTrip myBiz](https://mybiz.makemytrip.com/corporate/itc-on-travelling-expenses.html),
  [Tally](https://tallysolutions.com/gst/itc-on-outstation-hotel-stays/)

## Travel policy practice
- No law sets per diem or mileage for private employers.
- Typical mileage is ₹4–5/km for two-wheelers and ₹8–12/km for cars.
- Common practice is grade-based hotel bands or a fixed hotel per diem.
[Pluxee](https://www.pluxee.in/blog/corporate-employee-allowances-meal-petrol-and-travel-per-diem/),
[BTN Europe](https://www.businesstravelnewseurope.com/Columnists/Gaurav-Sundaram-Supplier-landscape-in-India-whats-different)

## Exit practice and EPFO
- **Exit steps:** exit interview, clearances, F&F, then relieving and experience letters. The letters are not
  statutory. Notice buy-out is commonly basic ÷ 30 per day.
  [Keka F&F policy](https://www.keka.com/full-and-final-settlement-policy),
  [Corrida Legal](https://corridalegal.com/relieving-letter-experience-letter-policy-india/),
  [India Briefing](https://www.india-briefing.com/doing-business-guide/india/human-resources-and-payroll/a-guide-to-terminating-employment-in-india)
- **EPFO:** the date of exit and its reason code (C, S, R, D, P) are recorded. Employees can mark the exit 2 months
  after the last contribution. Claims go through the composite claim form.
  [EPFO ECR annexure](https://www.epfindia.gov.in/site_docs/PDFs/OnlineECR_PDFs/ECR_Annexure-II_15042013.pdf),
  [EPFO claim SOP](https://www.epfindia.gov.in/site_docs/PDFs/Downloads_PDFs/Manual_SOP_ClaimSettlement.pdf)
