#!/usr/bin/env python3
"""Create a reproducible Kaggle 2M-recipe CSV sample for PantryPath.

This supports Wilmer Arlt Strömberg's Kaggle "Recipe Dataset (over 2M) Food",
whose CSV is RecipeNLG-compatible and adds a site column. The script scans the
file once and keeps the rows with the smallest stable hashes, avoiding a full
in-memory load. Run clean_recipes.py on the output to create the browser catalog.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import heapq
from pathlib import Path

REQUIRED_COLUMNS = {"title", "ingredients", "directions", "source", "NER"}
DEFAULT_SAMPLE_SIZE = 75_000
DEFAULT_SEED = "pantrypath-recipenlg-v1"


def rank_row(row: dict[str, str], seed: str, row_number: int) -> int:
    """Use content plus row number so duplicate records retain a stable order."""
    content = f"{seed}\0{row_number}\0{row.get('title', '')}\0{row.get('ingredients', '')}"
    return int.from_bytes(hashlib.blake2b(content.encode("utf-8"), digest_size=8).digest(), "big")


def sample_recipenlg(
    source_path: Path, output_path: Path, sample_size: int, seed: str, gathered_only: bool,
) -> tuple[int, int]:
    if sample_size < 1:
        raise ValueError("sample_size must be positive")
    selected: list[tuple[int, int, dict[str, str]]] = []
    rows_read = 0
    with source_path.open("r", encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        if not reader.fieldnames or not REQUIRED_COLUMNS.issubset(reader.fieldnames):
            missing = sorted(REQUIRED_COLUMNS - set(reader.fieldnames or []))
            raise ValueError(f"RecipeNLG CSV is missing columns: {', '.join(missing)}")
        for row_number, row in enumerate(reader):
            rows_read += 1
            if gathered_only and row.get("source") != "Gathered":
                continue
            # Empty titles or ingredient fields cannot produce usable PantryPath recipes.
            if not row.get("title", "").strip() or not row.get("ingredients", "").strip():
                continue
            rank = rank_row(row, seed, row_number)
            item = (-rank, -row_number, row)
            if len(selected) < sample_size:
                heapq.heappush(selected, item)
            elif item > selected[0]:
                heapq.heapreplace(selected, item)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    # Stable output order keeps generated PantryPath recipe IDs reproducible.
    kept = sorted(((-rank, -row_number, row) for rank, row_number, row in selected), key=lambda item: (item[0], item[1]))
    with output_path.open("w", encoding="utf-8", newline="") as destination:
        writer = csv.DictWriter(destination, fieldnames=["title", "ingredients", "directions", "source", "NER", "site"], extrasaction="ignore")
        writer.writeheader()
        writer.writerows(row for _, _, row in kept)
    return rows_read, len(kept)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="recipes_data.csv from Kaggle's Recipe Dataset (over 2M) Food")
    parser.add_argument("--output", type=Path, default=Path("data/recipenlg-sample.csv"))
    parser.add_argument("--sample-size", type=int, default=DEFAULT_SAMPLE_SIZE)
    parser.add_argument("--seed", default=DEFAULT_SEED)
    parser.add_argument("--all-sources", action="store_true", help="Include Recipes1M rows as well as the higher-quality Gathered rows")
    args = parser.parse_args()
    try:
        read, kept = sample_recipenlg(args.input, args.output, args.sample_size, args.seed, not args.all_sources)
    except (OSError, ValueError) as error:
        parser.exit(1, f"Error: {error}\n")
    print(f"Read {read:,} rows; wrote {kept:,} sampled rows to {args.output}")


if __name__ == "__main__":
    main()
