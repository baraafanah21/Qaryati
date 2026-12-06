# PCBS files (`data/pcbs`)

Official statistics of the **Palestinian Central Bureau of Statistics (PCBS)**, the publisher of all three files, used by `npm run db:seed:regions` ([src/seed/README.md](../../src/seed/README.md#npm-run-dbseedregions-sourced-villages)). They are public statistics, kept here unchanged so every value the seed writes can be checked against the original. **Downloaded on 2026-12-01** from pcbs.gov.ps.

**Terms of use:** the [PCBS terms of use](https://pcbs.gov.ps/en/reference/terms-of-use/) grant free rights to copy, distribute and reuse its material, on the condition that PCBS is named as the source. Source: Palestinian Central Bureau of Statistics (PCBS). The seed names PCBS as the publisher of each of the three source records it creates.

| File                                    | Title (as printed in the file)                                                                                              | Published                            | URL                                                                                      | SHA-256 (original)                                                 |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `localities-2017-class.xlsx`            | Palestinian Localities Guidance 2017 (دليل التجمعات السكانية الفلسطينية 2017)                                               | 2017 (edition year on its info page) | https://www.pcbs.gov.ps/Portals/_PCBS/Class/English/Geography/localities-2017-class.xlsx | `fcc133fb92f2d17637bc9c809afbff1f77ac83ab22716869e4dfd316fb6ad331` |
| `census-2017-final-results-summary.pdf` | Population, Housing and Establishments Census 2017: Census Final Results - Summary (Updated Version)                        | July 2018                            | https://www.pcbs.gov.ps/Downloads/book2383.pdf                                           | `25b8c899e4d9be4e480236f08b764fd957949608767c7adb7f0a302a90cb4f5f` |
| `census-2007-west-bank-summary.pdf`     | Population, Housing and Establishment Census 2007: Census Final Results in The West Bank - Summary (Population and Housing) | August 2008                          | https://www.pcbs.gov.ps/Downloads/book1487.pdf                                           | `322aa4f872da424d4cf96ecf1a47ea8b50f2e1f5af8bf5558811f8c193aceade` |

The guide's info page (https://www.pcbs.gov.ps/Portals/_PCBS/Class/English/Geography/localities-2017-InfoPage.docx, the link next to the workbook on the [standard classifications](https://www.pcbs.gov.ps/en/reference/standard-classifications/) page) says it "includes all the localities [that] show the presence of the population", 613 in all. The same file is linked from the Arabic page; both downloads are byte-identical.

## What the seed reads

| From                                    | Table, columns                                                                                                                                                                                                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `localities-2017-class.xlsx`            | The one sheet: `المحافظة` (governorate), `اسم التجمع` (Arabic name), `رمز التجمع` (locality code), `Locality Name` (English name). Serial number and notes are not used.                                                                                                  |
| `census-2017-final-results-summary.pdf` | **Table 29: Population\* in Palestine by Locality and Sex, 2017** (PDF pages 116–130), column `Both Sexes`, by `Locality code`. The table's note: it includes the population actually counted and estimates of the uncounted population from the post-enumeration survey. |
| `census-2007-west-bank-summary.pdf`     | **Table 26: Localities in the West Bank by Selected Indicators, 2007** (PDF pages 104–121), column `Total` (population), by `Locality code`.                                                                                                                              |

Rows are joined on the PCBS **locality code**, which both censuses and the guide share. Names come only from the guide: PDF text extraction breaks Arabic letters and diacritics, so the Arabic column of the census tables is never read. Two codes changed what they cover between the censuses; their 2007 totals are left out (`NOT_COMPARABLE_2007` in `src/seed/regions/regional-localities.ts`): 151220 (2007 "Ar Rajman", 2017 "Ar Rajman and Ad Dawa") and 151311 (2007 "Tall al Khashaba", 2017 "Alttawel and Tall al Khashaba").

## Text extractions

The seed does not parse `.xlsx` or `.pdf` at run time. It reads three text files made from the originals by `scripts/pcbs/extract.sh`, committed next to them so a reviewer can read and diff them:

| File                        | Made with                                                                                                   |
| --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `localities-2017-class.csv` | `node scripts/pcbs/xlsx-to-csv.mjs localities-2017-class.xlsx`: every cell exactly as stored, no dependency |
| `census-2017-table-29.txt`  | `pdftotext -layout -enc UTF-8 -f 116 -l 130 census-2017-final-results-summary.pdf` (poppler-utils)          |
| `census-2007-table-26.txt`  | `pdftotext -layout -enc UTF-8 -f 104 -l 121 census-2007-west-bank-summary.pdf`                              |

Run `scripts/pcbs/extract.sh` to regenerate them; `git diff` then shows any difference. The readers in `src/seed/regions/pcbs.ts` check every census row (females + males must equal the total), so a misread line stops the seed instead of writing a wrong number.

**A note on downloading:** in December 2026 the pcbs.gov.ps server sent the wrong intermediate certificate (GlobalSign GCC R3 instead of GCC R46), so `curl` fails with "unable to get local issuer certificate". Add the right one from the issuer URL in the site's certificate (`http://secure.globalsign.com/cacert/gsgccr46dvtlsca2025.crt`) to a CA bundle and pass it with `--cacert`; do not turn verification off.
