"""
Optional local helper script to inspect sheets and extract embedded images
from Safety Image 2026_Jan.xlsx into tools/output/ for review or upload.

Usage:
    pip install openpyxl
    python tools/extract_excel_images.py "s:\Drive T\QMR\QMPM Department\Safety Data\S-Safety promotion activities\2025-2026\1.Jan\Safety Image 2026_Jan.xlsx"
"""

import csv
import os
import sys
from pathlib import Path
import openpyxl


def extract_workbook(xlsx_path: str, out_dir: str = "tools/output") -> None:
    wb = openpyxl.load_workbook(xlsx_path, data_only=True)
    out = Path(out_dir)
    img_dir = out / "images"
    img_dir.mkdir(parents=True, exist_ok=True)

    print(f"Sheets found: {wb.sheetnames}")

    for sheet_name in wb.sheetnames:
        ws = wb[sheet_name]
        safe_sheet = "".join(c if c.isalnum() or c in "-_" else "_" for c in sheet_name)

        # Export sheet values as CSV
        csv_path = out / f"{safe_sheet}.csv"
        with open(csv_path, "w", newline="", encoding="utf-8-sig") as f:
            writer = csv.writer(f)
            for row in ws.iter_rows(values_only=True):
                if any(cell is not None and str(cell).strip() != "" for cell in row):
                    writer.writerow(["" if cell is None else cell for cell in row])
        print(f"Exported CSV: {csv_path}")

        # Export embedded images
        images = getattr(ws, "_images", [])
        for idx, img in enumerate(images, start=1):
            ext = getattr(img, "format", "png") or "png"
            anchor_row = ""
            try:
                anchor_row = f"_row{img.anchor._from.row + 1}"
            except Exception:
                pass
            img_path = img_dir / f"{safe_sheet}{anchor_row}_{idx}.{ext}"
            with open(img_path, "wb") as f:
                f.write(img._data())
        print(f"Extracted {len(images)} image(s) from sheet '{sheet_name}'")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Please provide path to the .xlsx file.")
        sys.exit(1)
    target = sys.argv[1]
    if not os.path.exists(target):
        print(f"File not found: {target}")
        sys.exit(1)
    extract_workbook(target)
