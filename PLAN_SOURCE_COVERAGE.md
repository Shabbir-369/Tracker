# Plan Source Coverage Inventory — `Plan, 2027.docx`

> **Canonical Source:** `Plan, 2027.docx` (15 pages A4, SHA-256: `ddf417b324def8fc59eaf675f0b0dd8e9a3729d9ae7c0dc539193da49bee45ec`)
> **Verification Status:** Milestones **B1–B3** are implemented on branch `feat/phase-b`. Direct OpenXML canonical extraction (`scripts/extract-canonical-plan.mjs`), automated parity verification (`scripts/verify-plan-parity.mjs`), and React DOM UI coverage (`src/plan/planUiCoverage.test.tsx`) are implemented and passing for all `101 / 101` blocks and `600 / 600` ordered `(anchorText, url)` hyperlinks. Interactive task execution (`B4`), Career/Analytics (`E`), and Firebase rules/emulator (`B/F`) remain queued for subsequent milestones.

---

## 1. Complete Section-by-Section Coverage Matrix (Pages 1–15)

| # | Source Heading / Section | Source Page(s) | Blocks | Source Items / Rows / Links | Target Location in Tracker | Bundling & Independence Strategy | Source Parity Status (Current) |
|---:|---|---|---|---:|---|---|---|
| 1 | **Title & 2027 Goal Banner** (`Plan, 2027`, `Jan 1, 2027 to Aug 2027 · Goal: paid internship by June, X LPA offer in placement season`) | Page 1 | `B000`–`B001` | 1 title + 1 subtitle (`X LPA` preserved verbatim) | `More -> Plan` (Overview), `Today` (Milestone ref), `More -> Settings` | Bundled read-only in `src/plan/canonicalPlan.ts` (`0` links) | Source inventoried · App parity pending Phase B |
| 2 | **College calendar 2027** (`Feb 4–6 Moonstone fest: Light`, `Mar 1–7 MST-1: Exam first: 1 DSA problem a day`, `Apr 11–18 MST-2: Exam first: 1 DSA problem a day`, `May End-sems: 5 problems a week, no new development`) | Page 1 | `B002`–`B003` | 4 calendar periods (`5×3` table) | `Plan` (College Calendar), `Smart Assign` scheduler, `Today` (active period badge) | Exact text & dates preserved verbatim; May exact exam dates left user-configurable without imposing MST daily (`1/day`) logic | Source inventoried · App parity pending Phase B |
| 3 | **Do first: internship and placement reality** (NIRF 5 LPA context, `medicaps.ac.in/placements`, May–Jun startup cold email `<120 words, 1 link, 2 follow-ups`, CGPA `8+` zero backlogs) | Page 1 | `B004`–`B008` | 1 paragraph + 3 bullets (`1` link) | `Plan` (Overview) & `Applications` (guidance) | Bundled verbatim; `1 / 1` link preserved (`https://www.medicaps.ac.in/placements`) | Source inventoried · App parity pending Phase B |
| 4 | **Read this first** (Apply from Jan, use existing hackathon/deployed work, referrals+off-campus, protect May end-sems, stay with C++) | Page 1 | `B009`–`B015` | 1 paragraph + 5 principles | `Plan` (Overview / Principles) | Bundled verbatim (`0` links) | Source inventoried · App parity pending Phase B |
| 5 | **Resources and how to measure them** (9 areas: DSA `495 problems`, Development Code Thread MERN, Core CS, LeetCode SQL 50, Aptitude, LLD `out of 10`, HLD `out of 8`, Communication `5-10 min`, Mocks `/10`) | Pages 1–2 | `B016`–`B017` | 9 data rows (`10×4` table) | `Plan` (Resources & Measures), `Progress` metric baselines | Bundled verbatim; keeps `495 problems` & `out of 8` & `5-10 min` verbatim while flagging discrepancies | Source inventoried · App parity pending Phase B |
| 6 | **Weekly routine** (Weekday `3 h 40 min`, Weekend `8 h 15 min` table + Sunday evening off / >=7h sleep + Wk 5 LeetCode contests + Sunday 5 old re-solves) | Page 2 | `B018`–`B021` | 6 routine rows + Total row (`8×3` table) + 2 rule paragraphs | `Plan` (Weekly Routine), `Settings` default capacity, `Smart Assign`, `DSA` (5 Sunday re-solve target) | Preserved verbatim; `5 re-solves every Sunday` kept distinct from `<3` pause threshold; `8h 15m` vs `8h 25m` row-sum flagged | Source inventoried · App parity pending Phase B |
| 7 | **Week by week: January to April** (Weeks `1–17` cumulative DSA `23→325`, Dev lectures `0–110`, Core CS/LLD, Weekly Apply `Resume`, `5..15`) | Page 3 | `B022`–`B024` | 17 weekly rows (`18×7` table) + rule note | `Plan` (Week-by-Week), `Today` (`This week`), `Smart Assign`, `Progress` | Stored as **independent** `canonicalWeeks[1..17]`—never coerced into matching `Monthly targets` (`B058`) | Source inventoried · App parity pending Phase B |
| 8 | **Syllabus by week: SQL and aptitude** (Weeks `1–17` cumulative SQL `0→50`, Aptitude topics & `40/20/0` Qs, `75%` accuracy, `<90s` by Aug, July timed mixed test) | Page 4 | `B025`–`B027` | 17 weekly rows (`18×4` table) + prose | `Plan` (SQL & Aptitude), `Today`, `Progress` | Stored verbatim & cross-linked to `B092` (`32` URLs) | Source inventoried · App parity pending Phase B |
| 9 | **Core CS: exact topics by week** (Weeks `1–8, 10–14, 16–17`; 1.5x speed, half-page notes + answer aloud; C++ OOP, Gate Smashers DBMS/CN, CodeHelp OS 1–31) | Pages 4–5 | `B028`–`B030` | 14 rows (`15×3` table) + study rule | `Plan` (Core CS), `Today`, `Progress` | Stored verbatim + linked to `B095`–`B098` revision URLs | Source inventoried · App parity pending Phase B |
| 10 | **System design: exact list** (`Apr wk 3` to `Aug wks 3–4`; LLD code it + HLD draw/explain; excludes file storage, video streaming, food ordering) | Pages 5–6 | `B031`–`B033` | 12 time-slot rows (`13×3` table) + exclusion note | `Plan` (System Design), `Today`, `Progress` | Preserves all `37 / 37` hyperlinks (`18` LLD + `19` HLD) verbatim | Source inventoried · App parity pending Phase B |
| 11 | **Interview prep and outreach: exact list** (`10` STAR stories Wks 3–12, Resume defence sheet, Mocks biweekly Wk 6 / weekly Jun, Outreach `5/wk` Jan / `10/wk` Feb+, Portals) | Page 6 | `B034`–`B039` | 5 requirement bullets | `Plan` (Interview Prep), `Applications`, `Progress` | Bundled verbatim + `10`-item trackable STAR prompts | Source inventoried · App parity pending Phase B |
| 12 | **Your day, in order** (`1 old re-solve -> Striver videos + ~3 new -> Dev + commit -> watch yesterday's video/1 fix + record today's 3-min -> Mon/Wed CS, Tue/Thu Apt, Fri Apps`) | Page 6 | `B040`–`B045` | 5 ordered execution steps | `Plan` (Daily Playbook) & `Smart Assign` ordering | Bundled verbatim; informs default task sort order on `Today` | Source inventoried · App parity pending Phase B |
| 13 | **Also part of the plan** (Biweekly LinkedIn/GitHub + README, Weekly Code without AI, max 1 hackathon/mo none in exam months, Jun Docker+CI, Jul company-tagged, Jun–Aug `15h/wk` internship split) | Pages 6–7 | `B046`–`B052` | 6 operational rules | `Plan` (Operating Rules), `Settings` / `Smart Assign` (Internship Mode `1h` weekday / `5h` weekend), `DSA` | Bundled verbatim; links Docker/GH Actions to `B099` | Source inventoried · App parity pending Phase B |
| 14 | **Interview skills to add** (Machine coding `10`, Debugging `12`, Paper coding `20`, Linux/Postman/SQLi/validation, GenAI basics, STAR answers `10`, OSS PRs `2`) | Page 7 | `B053`–`B055` | 7 skill rows (`8×3` table) + intro | `Plan` (Interview Prep), `Progress`, Quick Log | Bundled verbatim (`interviewSkillsTargets`) | Source inventoried · App parity pending Phase B |
| 15 | **Blank 10×2 table (Source Anomaly)** | Page 7 | `B056` | `10×2` empty cells (`20` blanks) | `Plan -> Source Notes` anomaly notice | Recorded in source metadata only (never creates blank tasks) | Source inventoried · App parity pending Phase B |
| 16 | **Monthly targets (running totals)** (End of `Jan–Aug`: DSA `74..450 + 50 re-solves`, SQL `50`, Aptitude `160..1,150`, Mocks `0..19`, Apps `23..220 + On and off campus`, Milestones + May/Jun pace notes) | Page 8 | `B057`–`B060` | 8 monthly rows (`9×7` table) + 2 notes | `Plan` (Monthly Targets), `Progress` (Monthly Plan vs Actual), `Today` (Next Milestone) | Stored as **independent** `canonicalMonths[1..8]`; May–Aug generated weekly allocations labelled explicitly as generated | Source inventoried · App parity pending Phase B |
| 17 | **Applications and outreach** (`Where to apply` 6 portals/`10` links, 6-step `How to apply`, Fri/Sat/Sun split, verbatim `Referral message`, verbatim `Cold email to a startup`) | Pages 8–9 | `B061`–`B073` | 6 portal rows (`10` links) + 6 steps + split + 2 templates | `Applications` (Pipeline, Portals, Templates), `Plan` (Outreach) | Keeps verbatim source text in `Plan`; templates parameterize `profile` (`name`, `passingYear`, `institution`, `course`, `offerTarget`) | Source inventoried · App parity pending Phase B |
| 18 | **January: day-by-day DSA list** (Fri 1–Sun 31; Striver topics + `74` LeetCode links + hard-one 7-day re-solve note for `493`, `410`, `4`) | Pages 9–10 | `B074`–`B077` | 31 daily rows (`32×3` table, `74` links) + note | `DSA`, `Plan` (DSA Roadmap), `Today` | Preserves all `74 / 74` canonical problems & exact schedule order | Source inventoried · App parity pending Phase B |
| 19 | **February: day-by-day DSA list (76 problems)** (Feb 1–28, zero repeats from Jan) | Pages 10–11 | `B078`–`B080` | 28 daily rows (`29×3` table, `76` links) | `DSA`, `Plan` (DSA Roadmap), `Today` | Preserves all `76 / 76` canonical problems (`74 -> 150`) | Source inventoried · App parity pending Phase B |
| 20 | **March and April: DSA by week** (9 weekly rows `Mar 1`–`Apr 26`, `175` problems `150 -> 325`) | Pages 11–12 | `B081`–`B083` | 9 weekly rows (`10×3` table, `175` links) | `DSA`, `Plan` (DSA Roadmap), `Smart Assign` | Preserves all `175 / 175` canonical problems (`105` Mar 1–29 + `70` Apr 5–26) | Source inventoried · App parity pending Phase B |
| 21 | **May to August: DSA by month** (May `20`, Jun `55`, Jul `50 -> 450`; Aug `50` timed re-solves `2 in 60 min`; Jun–Jul `12/wk` floor note) | Pages 12–13 | `B084`–`B086` | 4 monthly rows (`5×3` table, `175` links) + note | `DSA` (Months 5–8 + Timed Re-solve Pack), `Plan` (DSA Roadmap) | Preserves `125` new (`May–Jul`) + `50` Aug timed re-solves verbatim | Source inventoried · App parity pending Phase B |
| 22 | **Daily recording topics** (`17` weekly rows `Jan 1 (10 days)`–`Apr 26`, `122` exact daily prompts `Jan 1–May 2` + 5-item post-April rotation) | Pages 13–14 | `B087`–`B090` | 17 weekly rows (`18×2` table, `122` topics) + rotation rule | `Plan` (Communication), `Today` (daily recording prompt) | Preserves all `122` date-mapped prompts + post-May 2 rotation verbatim | Source inventoried · App parity pending Phase B |
| 23 | **Aptitude links** (`16` topics from `Percentages` to `Reading comprehension`, Lesson Video + Practice IndiaBix/GfG) | Page 15 | `B091`–`B092` | 16 topic rows (`17×3` table, `32` links) | `Plan` (Resources / Aptitude), `Today`, Quick Log | Preserves all `32 / 32` hyperlinks verbatim | Source inventoried · App parity pending Phase B |
| 24 | **Core CS and tool links** (`OOP`, `DBMS`, `OS`, `CN`, `Tools`, `Resume and mocks`) | Page 15 | `B093`–`B100` | 6 bullets (`20` links) | `Plan` (Resources) & module headers | Preserves all `20 / 20` hyperlinks verbatim | Source inventoried · App parity pending Phase B |

---

## 2. Source-Document Extraction & Arithmetic Audit Summary

Extracted programmatically from `Plan, 2027.docx`:
- **Structural completeness:** `15 / 15` rendered PDF pages (`1..15`), `101 / 101` OpenXML blocks (`B000`–`B100`), `3` header/footer XML entries (`footer2.xml`/`footer3.xml` page numbering), `0` footnotes/endnotes/comments.
- **DSA tokens (`B76`, `B80`, `B83`, `B85`):** `74` (Jan) + `76` (Feb) + `175` (Mar–Apr) + `125` (May–Jul) = **`450` unique LeetCode IDs (`0` duplicates)**, plus **`50` August timed re-solves** (`100%` subset of the `450`), all `500` entries carrying direct LeetCode URLs.
- **SQL & Aptitude (`B27`, `B58`):** `Wk 1–17` SQL rises `0 -> 50`; Aptitude sums `160` (Jan), `300` (Feb), `460` (Mar), `580` (Apr), then monthly cumulative `640` (May), `800` (Jun), `970` (Jul), `1,150` (Aug).
- **Hyperlinks:** `600` total hyperlinks (`500` LeetCode + `37` System Design + `32` Aptitude + `20` Core CS/Tools + `10` Job Portals + `1` Medicaps Placements).

---

## 3. Flagged Source Inconsistencies & Ambiguities (Preserved Verbatim)

> **Policy:** Every discrepancy in `Plan, 2027.docx` is preserved verbatim in the canonical data and surfaced transparently. Tracker never silently alters source values or invents synthetic allocations to make independent tables match.

| # | Inconsistency / Ambiguity in `Plan, 2027.docx` | Exact Source Values | Source Locations | How Tracker Preserves & Displays It |
|---:|---|---|---|---|
| 1 | **DSA total `495` vs `450 + 50`** | `495 problems` vs `450 new (Jan–Jul) + 50 re-solves (Aug)` | `B017 R1` (p.1) vs `B058–B059` (p.8), `B076/B080/B083/B085` (pp.9–13) | Preserves `"495 problems"` in `Resources`; measures Jan–Jul new progress against the `450` scheduled unique problems and Aug against `50` timed re-solves. |
| 2 | **Weekend routine total `8 h 15 min` vs `8 h 25 min` row sum** | Rows sum to `3h30 + 2h + 10m + 1h15 + 45m + 45m = 8 h 25 min` (`505m`), while `Total` row prints `8 h 15 min` (`495m`) | `B019` (p.2) | Renders `8 h 15 min` verbatim in canonical table + source note explaining the `10 min` row-sum difference; default editable weekend capacity = `495m` `[C]`. |
| 3 | **Aptitude weekly time (`B019` vs `B026`)** | `Weekly routine`: `Tue, Thu: 30 min` + `Weekend: 45 min/day` (`150m` Sat+Sun or `105m` 1 day) vs `B026`: `"about 2 hours 15 minutes"` (`45m` lesson + `80m` solving = `125m`) | `B019` (p.2) vs `B026` (p.4) | Preserves both verbatim; routine note surfaced alongside syllabus instructions. |
| 4 | **Week 13 & Week 17 vs End-of-Month totals (`B024` vs `B058`)** | `End of Mar` = `250 DSA`, `120 Apps`; `Week 13 (Mar 29–Apr 4)` ends at `255 DSA`, numeric `Apply` sum Wks `2–13` = `124` (+ `Resume`). `End of Apr` = `160 Apps` vs numeric `Apply` sum Wks `2–17` = `164`. | `B024` (p.3) vs `B058` (p.8) | Preserves **both** `Weekly` (`B024`) and `Monthly` (`B058`) targets **independently**. Monthly reports use calendar-month cutoffs (`<= Mar 31`, `<= Apr 30`); weekly reports use canonical week windows (`Wk 1..Wk 17`). Never forces reconciliation. |
| 5 | **HLD target count (`8` vs `5` vs `19` links)** | `Resources`: `Designs explained out of 8`; `Monthly`: `HLD 4` (Jul) / `HLD 5` (Aug); `System design`: `19` watch topics across `6` cells | `B017 R7` (p.2) vs `B058` (p.8) vs `B033` (p.6) | Tracks all `19` individual HLD watch/topic items and preserves `out of 8` (`Resources`) alongside `HLD 4 / 5` (`Monthly`) labels; HLD milestone count editable. |
| 6 | **Communication recording length** | `Resources`: `5-10 minute`; `Weekly routine`: `10 min`; `Daily steps` & `Recording topics`: `3-minute` / `3 minutes a day` | `B017 R8`, `B019` (p.2) vs `B044` (p.6), `B088` (p.13) | Uses `10 min` routine block (watch yesterday + record `3-min` today + note 1 fix) and displays source duration strings faithfully. |
| 7 | **Daily DSA rate prose vs actual schedule** | Prose: `"about 3 new a day"` vs Jan (`74 / 31 = 2.39/day`, `1–4/day`) and Feb (`76 / 28 = 2.71/day`, `1–4/day`) | `B042` (p.6) vs `B076`, `B080` (pp.9–11) | Shows exact scheduled count or calculated integer pace (`ceil`) rather than hardcoding `3`. |
| 8 | **College calendar & May End-sem dates** | `Moonstone fest`: `Feb 4–6` (`B003`) while `Wk 5 (Feb 1)` says `(fest)` (`B024`); `MST-2`: `Apr 11–18` starts Sunday while `Wk 15` starts Mon `Apr 12`; `End-sems`: `"May"` only (`5 problems/wk, no new dev`); `Wk 1` = `10` days (`Jan 1–10`) | `B003` (p.1), `B024` (p.3), `B060` (p.8) | Keeps `MST-1` & `MST-2` at `1 DSA/day`; keeps `May` at `5 DSA/week, 0 new dev` (never imposing `1/day` MST mode); allows user to enter exact `May` exam dates once known. |
| 9 | **`X LPA` vs `20+ LPA` & hardcoded batch text** | `X LPA` (`B001, B005, B010`) vs `20+ LPA track` (`B063 R5`); `2028 B.Tech IT student at Medicaps` / `2028 intern` / `SDE intern 2028` | `B001/B005/B010/B063/B072/B073` | Preserves verbatim text inside `Plan`; outreach templates & headers use editable `profile` fields (`passingYear=2028`, `offerTarget`, `institution`, `name` / Google display name fallback). |
| 10 | **Blank `10×2` table (`B056`)** | 20 empty cells between `Interview skills` and `Monthly targets` | Page 7 (`B056`) | Recorded as source formatting artifact; omitted from task generation. |

---

## 4. Reproducible Application Content Parity Verification (`verify-plan-parity` & `planUiCoverage`)

Tracker verifies source-document and UI parity directly against `Plan, 2027.docx`:

1. **Deterministic Direct Extractor (`scripts/verify-plan-parity.mjs` + `src/plan/canonicalPlan.parity.test.ts`):**
   - Reads `Plan, 2027.docx` directly from disk (`word/document.xml` and `word/_rels/document.xml.rels`), rather than relying on pre-baked JSON summaries.
2. **Exhaustive Full-Content, Ordered Multiset & Independence Assertions:**
   - **All Original Text Blocks (`B000`–`B100`):** Verifies normalized verbatim equality of **every** original heading, prose paragraph, bullet list item, rule note, outreach template, and table cell text across all 101 blocks—not merely numeric IDs and table counts.
   - **Ordered Hyperlink Multiset (`600 / 600`):** Compares all `600` hyperlink occurrences using an exact ordered multiset of `(blockIndex, rowIndex, colIndex, linkIndex, anchorText, normalizedUrl)` tuples (`500` LeetCode, `37` System Design, `32` Aptitude, `20` Core CS/Tools, `10` Portals, `1` Medicaps Placements), catching missing, duplicated, swapped, or mis-anchored links.
   - **Problem IDs & Order:** Asserts exact ordered equality between DOCX tables `B076`, `B080`, `B083`, `B085` and `CANONICAL_PLAN.dsaProblems` (`74` Jan + `76` Feb + `175` Mar–Apr + `125` May–Jul = `450` unique new; `50` Aug timed re-solves).
   - **Independent Weekly & Monthly Targets:** Asserts field-for-field equality of `Week by week` (`B024`, 17 rows), `SQL & Aptitude` (`B027`, 17 rows), and `Monthly targets` (`B058`, 8 data rows + headers) preserved independently with zero synthetic reconciliation.
   - **All Supporting Tables:** Asserts exact equality of `College calendar` (`B003`, 4 rows), `Resources` (`B017`, 9 rows), `Weekly routine` (`B019`, 7 rows), `Core CS` (`B030`, 14 rows), `System Design` (`B033`, 12 rows), `Interview skills` (`B055`, 7 rows), `Where to apply` (`B063`, 6 rows), `10 STAR stories` (`B035`), `Daily recording topics` (`B089`, 122 topics + `B090` 5-item rotation), `Aptitude links` (`B092`, 16 rows), and `Core CS & tool links` (`B095–B100`).
3. **Implemented Gate Status (Verified on `feat/phase-b`):**
   - `npm run verify:plan-parity` and `src/plan/canonicalPlan.parity.test.ts` execute directly against `Plan, 2027.docx` with zero skipped assertions (`101 / 101` blocks, `600 / 600` ordered hyperlinks, `450` unique new DSA, `50` Aug timed re-solves, `17` weekly rows, `8` monthly rows, `122` recording prompts).
   - `src/plan/planUiCoverage.test.tsx` renders `PlanPage` across all tabs and asserts `101 / 101` source block text parity + `600 / 600` ordered `(anchorText, url)` link parity in the rendered DOM.
   - Consistent long-session rule note: `[B]` Long Timer Session Safety Guard applies consistently when elapsed duration **exceeds 3 hours (`> 180` minutes)**.

---

## 5. Implemented Plan UI Coverage Matrix (`PlanPage.tsx`, Verified by `planUiCoverage.test.tsx`)

| Blocks | Source Section | Rendered Tab in `PlanPage.tsx` | Responsible Component | Verified Text & Links in DOM |
|---|---|---|---|---|
| `B000`–`B001` | Title & 2027 Goal Banner | Header (all tabs) | `PlanPage` | Full title & subtitle |
| `B002`–`B003` | College calendar 2027 | Overview & Calendar | `PlanPage` (`table`) | All 4 calendar periods |
| `B004`–`B008` | Do first: internship & placement reality | Overview & Calendar | `PlanPage` (`Card`) | Full intro + 3 bullets + `1` link |
| `B009`–`B015` | Read this first | Overview & Calendar | `PlanPage` (`Card`) | Intro + all 5 principles |
| `B016`–`B017` | Resources and how to measure them | Overview & Calendar | `PlanPage` (`table`) | All 9 area rows |
| `B018`–`B021` | Weekly routine + rest + contests/Sunday re-solve | Overview & Calendar | `PlanPage` (`Card`) | All 7 rows + 2 rule notes |
| `B022`–`B024` | Week by week: January to April | Weekly & Monthly | `PlanPage` (`table`) | Intro + all 17 weekly rows |
| `B025`–`B027` | Syllabus by week: SQL and aptitude | Weekly & Monthly + Recording & Aptitude | `PlanPage` | Instruction + all 17 rows |
| `B028`–`B030` | Core CS: exact topics by week | Core CS & Design | `PlanPage` (`table`) | Protocol + all 14 rows |
| `B031`–`B033` | System design: exact list | Core CS & Design | `PlanPage` (`table`) | Exclusion rule + 12 rows + `37` watch links |
| `B034`–`B039` | Interview prep and outreach: exact list | Prep, Outreach & Skills | `PlanPage` (`Card`) | Heading + 5 bullets (incl. 10 STAR stories) |
| `B040`–`B045` | Your day, in order | Overview & Calendar | `PlanPage` (`Card`) | Heading + 5 ordered steps |
| `B046`–`B052` | Also part of the plan | Overview & Calendar | `PlanPage` (`Card`) | Heading + 6 standing rules |
| `B053`–`B055` | Interview skills to add | Prep, Outreach & Skills | `PlanPage` (`table`) | Intro + all 7 skill rows |
| `B056` | Blank 10×2 table (Source Anomaly) | Source Discrepancies | `PlanPage` (`#10`) | Explicitly documented anomaly card |
| `B057`–`B060` | Monthly targets (running totals) | Weekly & Monthly | `PlanPage` (`table`) | 8 monthly rows + 2 pace notes |
| `B061`–`B073` | Applications, portals, steps & templates | Prep, Outreach & Skills | `PlanPage` (`table` + `Card`) | 6 portals (`10` links) + 6 steps + split + 2 templates |
| `B074`–`B077` | January day-by-day DSA list | DSA (450 + 50) -> Jan | `PlanPage` | Note + 31 rows (`74` LeetCode links) + hard rule |
| `B078`–`B080` | February day-by-day DSA list | DSA (450 + 50) -> Feb | `PlanPage` | Note + 28 rows (`76` LeetCode links) |
| `B081`–`B083` | March & April DSA by week | DSA (450 + 50) -> Mar–Apr | `PlanPage` | Note + 9 rows (`175` LeetCode links) |
| `B084`–`B086` | May to August DSA by month | DSA (450 + 50) -> May–Aug | `PlanPage` | 4 rows (`175` LeetCode links) + Jun–Jul note |
| `B087`–`B090` | Daily recording topics + rotation | Recording & Aptitude | `PlanPage` (`table`) | Protocol + 17 weeks (`122` prompts) + post-Apr note |
| `B091`–`B092` | Aptitude links | Recording & Aptitude | `PlanPage` (`table`) | All 16 topics (`32` links) |
| `B093`–`B100` | Core CS and tool links | Core CS & Design | `PlanPage` (`Card`) | Intro + 6 categories (`20` links) |
