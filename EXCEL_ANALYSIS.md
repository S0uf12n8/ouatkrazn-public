# EXCEL_ANALYSIS.md — Water Association (جمعية وتكرازن) Excel Analysis

> Generated 2026-06-26. Do not build any data feature before reading this file.

---

## 1. Files Overview

| File | Folder | Sheets | Purpose |
|---|---|---|---|
| `Portail.xlsx` | `الدخول/` | Feuil1 | Navigation portal — hyperlinks to other files/documents. Not a data file. |
| `BaseAdhérents.xls` | `مختلف الأداءات/` | BaseAdérents, البوابة | Master customer list with monthly membership/maintenance tracking |
| `DéconteAnnuel.xls` | `مختلف الأداءات/` | BASE, Feuil1-3 (×6 each), المجموع السنوي, المجمل السنوي, البوابة | Annual decount: all 12 months of readings/bills per customer; quarterly and annual summaries |
| `FacturesMonsuelles.xls` | `مختلف الأداءات/` | BaseImpression, طبع الفاتورات (×2), BaseConvoc, طبع الاستدعاءات, البوابة | Bill printing: data source + print layouts for bills and AGM invitation letters |
| `PaieMonsuels.xls` | `مختلف الأداءات/` | Janvier–Décembre (12 sheets), البوابة | **Primary data entry file** — one sheet per month, meter readings entered here |
| `PONT.xlsx` | `مختلف الأداءات/` | MOIS | Bridge: consolidates all 12 monthly sheets from PaieMonsuels via VLOOKUP into one 144-column view |
| `Les Cahiers.xlsx` | `مختلف الأداءات/` | المحاسبة, الأقساط الشهرية, جدول المداخيل | Account books: accounting summary, installment tracking, monthly income table |
| `RapportFinancier.xlsx` | `مختلف الأداءات/` | التقرير المالي 2023, جدول حسابات 2023, مداخيل 2023, مصاريف 2023 | Annual financial report: income vs. expenses, monthly balance |

---

## 2. Data Entities

### Customer (Adhérent / منخرط)
**Source:** `BaseAdhérents.xls → BaseAdérents` and `PaieMonsuels.xls → [any month sheet]`

| Field (Arabic) | Field (French) | Notes |
|---|---|---|
| رقم الترتيبي | N° séquentiel | Sequential ID (1, 2, 3…) |
| رقم العداد | N° compteur | Meter number — matches رقم الترتيبي (1:1 mapping in current data) |
| الاسم و النسب | Nom et prénom | Full name |
| مستفيد (1/0) | Bénéficiaire | Active member flag: 1 = active, 0 = inactive/struck off |

Currently **~130 customers**, IDs confirmed up to 101+ in the decount sheets.

### Meter Reading (Relevé / قراءة)
**Source:** `PaieMonsuels.xls → [month sheet]` rows, columns C–K

| Field (Arabic) | Field (French) | Notes |
|---|---|---|
| رقم الانخراط | N° adhérent | FK → Customer |
| الاسم و النسب | Nom | Denormalized from customer |
| CODE | CODE | Internal code per customer per month (e.g., A1, B1…) |
| القديم | Ancien index | Previous meter reading (m³) |
| الجديد | Nouvel index | New meter reading (m³) |
| الفرق | Différence | Consumption = Nouveau - Ancien |
| الثمن | Montant eau | Water charge = Différence × 4 DH |
| الصيانة | Maintenance | Fixed: 10 DH/month |
| الأقساط | Versements | Installment payments on outstanding debt |
| الدعائر | Pénalités | Late payment penalties |
| المجموع | Total | = Eau + Maintenance + Versements + Pénalités |

### Bill (Facture / فاتورة)
**Source:** `FacturesMonsuelles.xls → BaseImpression` (data) + `طبع الفاتورات` (print layout)

A bill is a monthly statement. It has **3 physical copies**:
1. **إشعار بالأداء** — Payment notice (given to customer)
2. **وصل الاستخلاص** — Collection receipt (stamped on payment)
3. **الـمـحـاسـبـة** — Accounting copy (kept by association)

| Field | Notes |
|---|---|
| تاريخ الإشعار | Bill issue date |
| يودى قبل | Due date (≈ 10 days after issue date) |
| الجولة | Billing round (global counter across all years — e.g., round 41 = May 2026) |
| All reading fields | Same as meter reading above |

### Payment (Paiement / أداء)
**Source:** Recorded in `PaieMonsuels.xls` when المجموع is paid. Tracked in `Les Cahiers.xlsx → المحاسبة`.

### Tariff (Tarif / التعريفة)
**Source:** Hardcoded in every monthly sheet header

| Parameter | Value |
|---|---|
| ثمن المتر المكعب (Price/m³) | **4.00 DH** |
| الصيانة (Maintenance) | **10.00 DH/month** |
| الـقـن (Membership fee) | **1.00 DH/month** (tracked in BaseAdhérents separately) |

**No tiered pricing found.** Single flat rate: 4 DH/m³ regardless of consumption volume.

---

## 3. Customer Data — BaseAdhérents

### Column Headers (row 3, BaseAdérents sheet)

| Col | Arabic | Meaning |
|---|---|---|
| A | الرقم الترتيبي | Sequential number |
| B | رقم العداد | Meter number |
| C | الاسم و النسب | Full name |
| D | الـقـن (يناير) | Membership fee January (=1 if active) |
| E | الصيانة (يناير) | Maintenance January (=10 if active) |
| F | الـقـن (فبراير) | Membership fee February |
| G | الصيانة (فبراير) | Maintenance February |
| … | (repeated for each month) | 2 columns per month × 12 months |

### Sample Data (rows 4–6)

| رقم | عداد | الاسم | قن (يناير) | صيانة (يناير) |
|---|---|---|---|---|
| 1 | 1 | منخرط 1 | 1 | 10 |
| 2 | 2 | منخرط 2 | 1 | 10 |
| 3 | 3 | منخرط 3 | 1 | 10 |

### Key Notes
- Row 0 explains: `ضع العدد 1 في الخلية الخاصة بقن كل مستفيد` = "Put 1 for active member, 0 for inactive or struck off"
- The year (`السنة = 2026`) is in cell C3, referenced by PONT.xlsx via `=[1]BaseAdérents!$C$3`
- Membership fee (قن = 1 DH) is tracked here but **not on the monthly bill** — it's collected separately at AGM

---

## 4. Billing Logic — FacturesMonsuelles + DéconteAnnuel

### Data Entry Flow
```
Operator reads meter → enters القديم + الجديد in PaieMonsuels.xls [month sheet]
→ PONT.xlsx aggregates all months via VLOOKUP
→ DéconteAnnuel.xls BASE sheet consolidates annually
→ FacturesMonsuelles.xls BaseImpression pulls current month for printing
→ Bill printed (3 copies per customer)
```

### Bill Calculation (per customer, per month)

| Step | Formula | Example (Customer 1, January) |
|---|---|---|
| 1. Consumption | `الجديد − القديم` | 159 − 155 = **4 m³** |
| 2. Water charge | `الفرق × 4` | 4 × 4 = **16 DH** |
| 3. Maintenance | Fixed = **10 DH** | 10 DH |
| 4. Installments | Carried from `Les Cahiers الأقساط` | 0 DH (if no debt) |
| 5. Late fees | Charged if paid after due date | 0 DH (if on time) |
| 6. **Total** | `الثمن + الصيانة + الأقساط + الدعائر` | 16 + 10 = **26 DH** |

### Fixed Charges on Every Bill
- **Maintenance (الصيانة)**: 10 DH/month — always charged regardless of consumption
- **Installments (الأقساط)**: scheduled repayments of outstanding arrears
- **Late fees (الدعائر)**: penalty for payment after due date

### Billing Round (الجولة)
- A global counter that increments every month across all years
- Example: January 2025 = round 13, December 2025 = round 24, May 2026 = round 41
- The association has been operating for multiple years; round 1 was the first billing month

### Bill Due Date
- Issue date: last day of the month (e.g., 2026-01-28)
- Due date: approximately 10 days after issue (e.g., 2026-02-08)

---

## 5. Payment Tracking — PaieMonsuels + Les Cahiers

### PaieMonsuels Monthly Sheet Structure (identical for all 12 months)

**Header rows (rows 0–5):**
```
Row 0: Month number, "الصيانة", "Dh", "10", "ثمن المتر المكعب:", "4"
Row 1: "الجولة", <round_number>, "Dh"
Row 2: "تاريخ الإشعار:", <issue_date>, "يودى قبل", <due_date>
Row 3: Month name in Arabic
Row 4: Column headers (see Meter Reading entity above)
Row 5: Year + CODE row (internal reference codes O1–O8 for the month)
```

**Data rows (rows 6–~156):** One row per customer.

### How Payments Link to Customers
- `رقم الانخراط` (customer ID) is the primary key
- PONT.xlsx VLOOKUP: `=VLOOKUP($A8, [Janvier]!$A$7:$K$156, col, FALSE)` — looks up customer ID in each monthly sheet to retrieve all 10 billing columns
- If a customer pays: المجموع is recorded as collected in that month's sheet
- Unpaid amounts roll over as `الأقساط` (installments) in future months

### Les Cahiers — المحاسبة Sheet (Accounting Summary)

| Column | Arabic | Notes |
|---|---|---|
| الجولة | Round | Billing round number |
| التاريخ | Date | Collection date |
| المداخيل | Income | Total collected this round |
| المصاريف | Expenses | Expenses this round |
| الفائض | Surplus | Income − Expenses (if > 0) |
| العجز | Deficit | Expenses − Income (if > 0) |
| الباقي الصافي | Net balance | Running balance |
| توقيع الرئيس | President signature | |
| توقيع الأمين | Secretary signature | |

### Les Cahiers — الأقساط الشهرية Sheet (Installments)

| Column | Arabic | Notes |
|---|---|---|
| رقم الانخراط | Customer ID | |
| الاسم و النسب | Name | |
| الواجب أداؤه | Amount due | Total outstanding debt |
| التسبيق | Advance | Advance payment received |
| القسط 1–8 | Installment 1–8 | Monthly installment payments |

### Les Cahiers — جدول المداخيل Sheet (Income Table)

Income categories tracked monthly:
1. عائدات الماء — Water revenues
2. دعائر التأخير — Late fees
3. (other categories as rows)

---

## 6. Tariff Structure

**Single flat-rate tariff (no tiered/progressive pricing):**

| Charge | Amount | Frequency |
|---|---|---|
| ثمن المتر المكعب | **4.00 DH/m³** | Per m³ consumed |
| الصيانة | **10.00 DH** | Monthly, per active customer |
| الـقـن (membership) | **1.00 DH** | Monthly (tracked separately in BaseAdhérents) |

**No TVA (VAT) found.** No seasonal pricing. No tiered pricing brackets. The 4 DH/m³ rate appears consistently across all years analyzed (2025–2026).

---

## 7. Reports — RapportFinancier.xlsx

### Income Categories (مداخيل — pulled from DéconteAnnuel المجموع السنوي)
| Arabic | French | Source column |
|---|---|---|
| عائدات الماء | Produits eau | المجموع السنوي!$F (water charges) |
| الصيانة | Maintenance | المجموع السنوي!$I |
| الأقساط الشهرية | Versements mensuels | المجموع السنوي!$Q |
| دعائر التأخير | Pénalités retard | المجموع السنوي!$M |
| انخراطات جديدة | Nouvelles adhésions | (manual entry) |
| مداخيل مختلفة | Recettes diverses | (manual entry) |

### Expense Categories (مصاريف — manual entry, SUM per month)
| Arabic | French |
|---|---|
| فواتير الكهرباء | Factures électricité |
| القابض | Salaire percepteur |
| أدوات المكتب | Fournitures bureau |
| نشاط 1 | Activité 1 |
| نشاط 2 | Activité 2 |
| المحاسبة | Comptabilité |
| التسجيل في الضريبة | Enregistrement fiscal |
| الاشتراك بالهاتف | Abonnement téléphone |

### جدول حسابات (Accounting Table) Formulas
- `Income (C)` = pulled from `مداخيل 2023!K[row]` (monthly total income)
- `Expenses (D)` = pulled from `مصاريف 2023!T[row]` (monthly total expenses)
- `Surplus/Deficit (E)` = `C − D` (income minus expenses)
- `Net Balance (F)` = `Previous balance + E` (running cumulative balance)

---

## 8. PONT.xlsx — Bridge File

**Purpose:** Consolidates all 12 monthly payment sheets (from PaieMonsuels) into a single 144-column annual view.

**Structure (MOIS sheet):**
- Row 1: Month numbers 1–12, with rates: Maintenance=10 DH, Price=4 DH/m³
- Row 2: جولة (round numbers) for each month
- Row 3: Issue dates and due dates for each month
- Row 4: Month names (يناير through دجنبر)
- Row 7: Year (pulled from BaseAdérents!C3)
- Rows 8–~158: One row per customer, 12 × 11 columns of data

**Key Formula Pattern:**
```excel
A8: =[PaieMonsuels]Janvier!$A7          → Customer ID (from January sheet)
B8: =VLOOKUP($A8,[PaieMonsuels]Janvier!$A$7:$K$156, 2, FALSE)  → Name
C8: =VLOOKUP($A8,[PaieMonsuels]Janvier!$A$7:$K$156, 3, FALSE)  → CODE
D8: =VLOOKUP($A8,[PaieMonsuels]Janvier!$A$7:$K$156, 4, FALSE)  → Old reading
E8: =VLOOKUP($A8,[PaieMonsuels]Janvier!$A$7:$K$156, 5, FALSE)  → New reading
F8: =VLOOKUP($A8,[PaieMonsuels]Janvier!$A$7:$K$156, 6, FALSE)  → Consumption (diff)
G8: =VLOOKUP($A8,[PaieMonsuels]Janvier!$A$7:$K$156, 7, FALSE)  → Water charge
H8: =VLOOKUP($A8,[PaieMonsuels]Janvier!$A$7:$K$156, 8, FALSE)  → Maintenance
I8: =VLOOKUP($A8,[PaieMonsuels]Janvier!$A$7:$K$156, 9, FALSE)  → Installments
J8: =VLOOKUP($A8,[PaieMonsuels]Janvier!$A$7:$K$156,10, FALSE)  → Late fees
K8: =VLOOKUP($A8,[PaieMonsuels]Janvier!$A$7:$K$156,11, FALSE)  → Total
```
This pattern repeats for each of the 12 months (columns A–K, M–W, Y–AI, AK–AU, AW–BG, BI–BS, BU–CE, CG–CQ, CS–DC, DE–DO, DQ–EA, EC–EM).

---

## 9. Portail.xlsx

Navigation portal with two sections:
- **LES FINENCEMENTS** (Financing): links to older financial Excel files (`الجمعية 2020 2021.XLS`, `الدفاتر السنوية.xlsx`, `حسابات جمعية الانبعاث 3.xlsx`)
- **DOCUMENTATION**: links to Word documents (`الواجهة 2.docx`, `تقرير 2014 2017.docx`, `لائحة الحضور.docx`)

Not a data-entry file. No data to import from this file.

---

## 10. Key Formulas — Plain English Translation

| Cell | Raw Formula | Plain English |
|---|---|---|
| `الفرق` (any monthly sheet) | `الجديد − القديم` | Consumption = New meter reading − Old meter reading (m³) |
| `الثمن` (any monthly sheet) | `الفرق × 4` | Water charge = Consumption × 4 DH/m³ |
| `المجموع` (any monthly sheet) | `الثمن + الصيانة + الأقساط + الدعائر` | Total bill = Water + Maintenance + Installments + Late fees |
| PONT.xlsx `B8` | `=VLOOKUP($A8,[Janvier]!$A$7:$K$156,2,FALSE)` | Look up customer by ID in January sheet, return their name |
| PONT.xlsx `F8` | `=VLOOKUP($A8,[Janvier]!$A$7:$K$156,6,FALSE)` | Look up customer in January, return consumption (m³) |
| RapportFinancier `E5` | `=C5-D5` | Monthly surplus/deficit = Income − Expenses |
| RapportFinancier `F5` | `=F4+E5` | Running balance = Previous balance + This month's surplus/deficit |
| RapportFinancier `C9` | `='مداخيل 2023'!C15` | Pull water income from income sheet |
| RapportFinancier `C10` | `='مداخيل 2023'!D15` | Pull maintenance income from income sheet |
| مداخيل `K3` | `=SUM(C3:J3)` | Total monthly income = sum of all income categories for that month |
| مداخيل `C3` | `='[DéconteAnnuel]المجموع السنوي'!$F$4` | Pull water revenues from annual summary sheet |
| مصاريف `T8` | `=SUM(C8:S8)` | Total monthly expenses = sum of all expense categories |
| مصاريف `C8` | `=SUM(C3:C7)` | Total electricity expense for January = sum of individual items |
| BaseAdérents (legend) | `مستفيد = 1` | Active member — charges apply |
| BaseAdérents (legend) | `غير مستفيد = 0` | Inactive/struck off — no charges |
| DéconteAnnuel `Feuil1` row | `-155 × 4 = -620` | Negative values = old readings not yet reset for new year (data anomaly, not real debt) |

---

## 11. Recommended SQLite Database Schema

Based on the Excel analysis, here is the recommended schema for the app:

```sql
-- Customers / Adhérents
CREATE TABLE customers (
    id            INTEGER PRIMARY KEY,  -- رقم الانخراط / رقم الترتيبي
    meter_number  TEXT UNIQUE NOT NULL, -- رقم العداد (currently = id, but may diverge)
    name          TEXT NOT NULL,        -- الاسم و النسب
    active        INTEGER NOT NULL DEFAULT 1,  -- 1=مستفيد, 0=غير مستفيد
    created_at    TEXT DEFAULT (datetime('now'))
);

-- Tariff settings (editable by admin)
CREATE TABLE tariffs (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    price_per_m3      REAL NOT NULL DEFAULT 4.0,   -- ثمن المتر المكعب
    maintenance_fee   REAL NOT NULL DEFAULT 10.0,  -- الصيانة الشهرية
    membership_fee    REAL NOT NULL DEFAULT 1.0,   -- الـقـن الشهري
    effective_from    TEXT NOT NULL,               -- date this tariff took effect
    created_at        TEXT DEFAULT (datetime('now'))
);

-- Monthly meter readings + billing (one row per customer per month)
CREATE TABLE readings (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id     INTEGER NOT NULL REFERENCES customers(id),
    billing_round   INTEGER NOT NULL,       -- الجولة (global round counter)
    year            INTEGER NOT NULL,
    month           INTEGER NOT NULL,       -- 1–12
    old_reading     REAL NOT NULL,          -- القديم
    new_reading     REAL NOT NULL,          -- الجديد
    consumption     REAL GENERATED ALWAYS AS (new_reading - old_reading) STORED,  -- الفرق
    tariff_id       INTEGER REFERENCES tariffs(id),
    issue_date      TEXT,                   -- تاريخ الإشعار
    due_date        TEXT,                   -- يودى قبل
    created_at      TEXT DEFAULT (datetime('now')),
    UNIQUE(customer_id, year, month)
);

-- Bills (one per reading, with computed amounts)
CREATE TABLE bills (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    reading_id      INTEGER UNIQUE NOT NULL REFERENCES readings(id),
    customer_id     INTEGER NOT NULL REFERENCES customers(id),
    water_charge    REAL NOT NULL,    -- الثمن = consumption × price_per_m3
    maintenance     REAL NOT NULL,    -- الصيانة (fixed)
    installments    REAL NOT NULL DEFAULT 0,  -- الأقساط
    late_fees       REAL NOT NULL DEFAULT 0,  -- الدعائر
    amount_due      REAL NOT NULL,    -- المجموع = water + maintenance + installments + late_fees
    amount_paid     REAL NOT NULL DEFAULT 0,
    status          TEXT NOT NULL DEFAULT 'unpaid' CHECK(status IN ('unpaid','partial','paid')),
    created_at      TEXT DEFAULT (datetime('now'))
);

-- Payment receipts (multiple payments per bill possible)
CREATE TABLE payments (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    bill_id     INTEGER NOT NULL REFERENCES bills(id),
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    amount      REAL NOT NULL,
    paid_at     TEXT NOT NULL DEFAULT (datetime('now')),
    notes       TEXT
);

-- Expenses (مصاريف)
CREATE TABLE expenses (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    year        INTEGER NOT NULL,
    month       INTEGER NOT NULL,
    category    TEXT NOT NULL,   -- فواتير الكهرباء, القابض, أدوات المكتب, etc.
    amount      REAL NOT NULL,
    notes       TEXT,
    created_at  TEXT DEFAULT (datetime('now'))
);

-- Audit log
CREATE TABLE audit_log (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER REFERENCES users(id),
    action      TEXT NOT NULL,
    table_name  TEXT,
    record_id   INTEGER,
    old_value   TEXT,
    new_value   TEXT,
    created_at  TEXT DEFAULT (datetime('now'))
);
```

### Schema Notes
- `readings.consumption` is computed from `new_reading - old_reading` (matches Excel's `الفرق`)
- `bills.water_charge` = `consumption × tariff.price_per_m3` (matches Excel's `الثمن = الفرق × 4`)
- `bills.amount_due` = `water_charge + maintenance + installments + late_fees` (matches Excel's `المجموع`)
- The `billing_round` (جولة) is a global counter; store it to match historical PDF bill numbers
- `tariffs` table allows rate changes over time — current rate is 4.00 DH/m³, maintenance 10 DH
- Installments (الأقساط) represent partial payments of arrears; track via `bills.installments` + `payments`
- The `customers.id` should use the existing sequential numbers from the Excel (1, 2, 3…) to preserve continuity

---

## Summary of Key Business Rules

1. **Consumption** = New reading − Old reading (m³)
2. **Water charge** = Consumption × **4.00 DH/m³** (flat rate, no tiers)
3. **Monthly maintenance** = **10.00 DH** per active customer regardless of consumption
4. **Monthly membership (قن)** = **1.00 DH** (tracked separately in BaseAdhérents, not on the monthly bill)
5. **Total bill** = Water charge + Maintenance + Installments + Late fees
6. **Due date** ≈ 10 days after issue date
7. **Billing round** (جولة) = global sequential counter across all years
8. An inactive customer (مستفيد = 0) does not receive a bill
9. Outstanding debt can be converted to installment payments tracked in Les Cahiers
10. There is no TVA, no tiered pricing, no seasonal rate change found in any file
