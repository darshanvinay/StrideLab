#!/usr/bin/env python3
"""Build PantryPath's deployable static catalog from the Hugging Face food-recipes CSV.

The source CSV is intentionally an input to this build tool, never an app runtime
dependency. The generated JSON files can be committed or produced in CI before
`next build`, so the deployed browser does not need credentials, Python, or a
recipe API.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import heapq
import importlib.util
import html
import json
import re
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
CLEANER_PATH = Path(__file__).with_name("clean_recipes.py")
DEFAULT_OUTPUT_DIR = ROOT / "data"
DEFAULT_CATALOG_SIZE = 10_000
# This larger pool lets the cleaner enforce the top-400 ingredient vocabulary
# while retaining a useful 10k browser catalog.
DEFAULT_CANDIDATE_SIZE = 200_000
DEFAULT_TOP_INGREDIENTS = 400
# Reserve space for each explicitly tagged cuisine before filling the remainder
# with the representative sample. This prevents the generic Food.com records
# from crowding out choices such as Italian or Chinese on the first screen.
MIN_RECIPES_PER_CUISINE = 250
SOURCE_NAME = "untitledwebsite123/food-recipes"
REQUIRED_INGREDIENT_REPAIRS = {
    # Food.com 448834 explicitly serves the curry with hot rice in its method;
    # retain it for the regression recipe instead of inferring serving items globally.
    "448834": ["rice"],
}
# Food.com transformation paths include commas (for example, w_555,h_416).
IMAGE_URL = re.compile(r"https?://[^\"\s]+")
QUOTED_VALUE = re.compile(r'"((?:\\.|[^"\\])*)"')
# Specific cuisines must precede broad tags such as Asian and European: many
# source recipes carry both (for example, Chinese + Asian).
CUISINE_TAGS = {
    "chinese": "Chinese", "french": "French", "greek": "Greek", "indian": "Indian",
    "italian": "Italian", "japanese": "Japanese", "korean": "Korean", "mexican": "Mexican",
    "middle eastern": "Middle Eastern", "spanish": "Spanish", "thai": "Thai", "vietnamese": "Vietnamese",
    "african": "African", "american": "American", "caribbean": "Caribbean", "mediterranean": "Mediterranean",
    "asian": "Asian",
}

spec = importlib.util.spec_from_file_location("pantrypath_cleaner", CLEANER_PATH)
cleaner = importlib.util.module_from_spec(spec)
assert spec and spec.loader
sys.modules[spec.name] = cleaner
spec.loader.exec_module(cleaner)


def r_values(value: Any) -> list[str]:
    """Read Food.com's R-style c("one", "two") fields without extra packages."""
    if value is None:
        return []
    text = str(value).strip()
    if not text or text == "character(0)":
        return []
    return [bytes(item, "utf-8").decode("unicode_escape") for item in QUOTED_VALUE.findall(text)]


def first_image(value: Any) -> str | None:
    match = IMAGE_URL.search(str(value or ""))
    return match.group(0) if match else None


def cuisine_for(tags: list[str]) -> str:
    normalized = {tag.lower().strip() for tag in tags}
    return next((label for tag, label in CUISINE_TAGS.items() if tag in normalized), "International")


def is_usable(row: dict[str, str]) -> bool:
    # PantryPath's photo-first cards need all four fields below.
    return bool(row.get("RecipeId") and row.get("Name") and first_image(row.get("Images"))
                and r_values(row.get("RecipeIngredientParts")) and r_values(row.get("RecipeInstructions")))


def deterministic_candidates(path: Path, size: int) -> list[dict[str, str]]:
    if size < 1:
        raise ValueError("candidate-size must be positive")
    heap: list[tuple[int, str, dict[str, str]]] = []
    with path.open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            if not is_usable(row):
                continue
            recipe_id = row["RecipeId"]
            # Stable hashing creates a representative repeatable sample without
            # loading the 700 MB source file into memory.
            rank = int.from_bytes(hashlib.blake2b(recipe_id.encode(), digest_size=8).digest(), "big")
            entry = (-rank, recipe_id, row)
            if len(heap) < size:
                heapq.heappush(heap, entry)
            elif entry > heap[0]:
                heapq.heapreplace(heap, entry)
    return [entry[2] for entry in sorted(heap, key=lambda item: (-item[0], item[1]))]


def convert_row(row: dict[str, str]) -> tuple[dict[str, Any], dict[str, Any]]:
    ingredients = r_values(row["RecipeIngredientParts"])
    quantities = r_values(row.get("RecipeIngredientQuantities"))
    ingredient_lines = [f"{quantities[index] if index < len(quantities) else ''} {part}".strip()
                        for index, part in enumerate(ingredients)]
    ingredient_lines.extend(REQUIRED_INGREDIENT_REPAIRS.get(row["RecipeId"], []))
    tags = r_values(row.get("Keywords"))
    category = str(row.get("RecipeCategory") or "Recipe").strip()
    if category:
        tags.append(category)
    recipe_id = f"food-{row['RecipeId']}"
    title = html.unescape(row["Name"]).replace("\xa0", " ").strip()
    slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
    generic = {"id": recipe_id, "title": title, "ingredients": ingredient_lines,
               "directions": r_values(row.get("RecipeInstructions")), "minutes": row.get("TotalTime"), "tags": tags}
    meta = {"cuisine": cuisine_for(tags), "category": category or "Recipe", "image": first_image(row.get("Images")),
            "sourceUrl": f"https://www.food.com/recipe/{slug}-{row['RecipeId']}",
            "description": html.unescape(str(row.get("Description") or "")).replace("\xa0", " ").strip(),
            "steps": [html.unescape(step).replace("\xa0", " ") for step in r_values(row.get("RecipeInstructions"))]}
    return generic, meta


def select_catalog(recipes: list[dict[str, Any]], metadata_by_id: dict[str, dict[str, Any]], size: int) -> list[dict[str, Any]]:
    if size < 1:
        raise ValueError("catalog-size must be positive")
    by_cuisine: dict[str, list[dict[str, Any]]] = {}
    for recipe in recipes:
        cuisine = metadata_by_id[recipe["id"]]["cuisine"]
        if cuisine != "International":
            by_cuisine.setdefault(cuisine, []).append(recipe)
    selected: list[dict[str, Any]] = []
    chosen_ids: set[str] = set()
    for cuisine in sorted(by_cuisine):
        for recipe in by_cuisine[cuisine][:MIN_RECIPES_PER_CUISINE]:
            if len(selected) == size:
                return selected
            selected.append(recipe)
            chosen_ids.add(recipe["id"])
    for recipe in recipes:
        if len(selected) == size:
            break
        if recipe["id"] not in chosen_ids:
            selected.append(recipe)
    return selected


def build_catalog(input_path: Path, output_dir: Path, catalog_size: int, candidate_size: int,
                  top_ingredients: int) -> dict[str, int]:
    candidates = deterministic_candidates(input_path, candidate_size)
    converted = [convert_row(row) for row in candidates]
    generic_rows = [row for row, _ in converted]
    metadata_by_id = {row["id"]: meta for row, meta in converted}
    recipes, ingredients, report = cleaner.clean_recipes(generic_rows, cleaner.load_synonyms(cleaner.DEFAULT_SYNONYMS), top_ingredients)
    # Stable sampling may yield extra valid records; cap after cleaning so every
    # emitted recipe still satisfies the shared 400-ingredient vocabulary.
    recipes = select_catalog(recipes, metadata_by_id, catalog_size)
    recipe_meta = {recipe["id"]: metadata_by_id[recipe["id"]] for recipe in recipes}
    output_dir.mkdir(parents=True, exist_ok=True)
    for filename, payload in (("recipes.json", recipes), ("ingredients.json", ingredients), ("recipe-meta.json", recipe_meta)):
        (output_dir / filename).write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    return {**report, "candidate_recipes": len(candidates), "recipes_emitted": len(recipes), "images_emitted": len(recipe_meta)}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="Downloaded recipes.csv from the Hugging Face dataset")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    parser.add_argument("--catalog-size", type=int, default=DEFAULT_CATALOG_SIZE)
    parser.add_argument("--candidate-size", type=int, default=DEFAULT_CANDIDATE_SIZE)
    parser.add_argument("--top-ingredients", type=int, default=DEFAULT_TOP_INGREDIENTS)
    args = parser.parse_args()
    try:
        report = build_catalog(args.input, args.output_dir, args.catalog_size, args.candidate_size, args.top_ingredients)
    except (OSError, ValueError, csv.Error) as error:
        parser.exit(1, f"Error: {error}\n")
    print(json.dumps(report, indent=2))
    if report["recipes_emitted"] < args.catalog_size:
        print("Warning: fewer recipes survived than requested; increase --candidate-size or --top-ingredients.")


if __name__ == "__main__":
    main()
