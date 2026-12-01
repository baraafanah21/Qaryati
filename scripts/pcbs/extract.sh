#!/usr/bin/env bash
# Regenerates the text files in data/pcbs/ from the original PCBS files next to
# them (data/pcbs/README.md). Needs pdftotext (poppler-utils) and Node.
# The output is committed; run this only to check it or after replacing a file.
set -euo pipefail
cd "$(dirname "$0")/../../data/pcbs"

node ../../scripts/pcbs/xlsx-to-csv.mjs localities-2017-class.xlsx > localities-2017-class.csv
# Table 29 of the 2017 summary: PDF pages 116-130.
pdftotext -layout -enc UTF-8 -f 116 -l 130 census-2017-final-results-summary.pdf \
  census-2017-table-29.txt
# Table 26 of the 2007 West Bank summary: PDF pages 104-121.
pdftotext -layout -enc UTF-8 -f 104 -l 121 census-2007-west-bank-summary.pdf \
  census-2007-table-26.txt
echo "data/pcbs: text files regenerated; git diff shows any change."
