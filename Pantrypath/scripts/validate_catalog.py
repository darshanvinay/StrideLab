#!/usr/bin/env python3
"""Validate cleaned recipes and emit a machine-readable exclusion report."""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROTEINS = {
    "prawn": "shrimp", "prawns": "shrimp", "shrimp": "shrimp", "chicken": "chicken",
    "beef": "beef", "pork": "pork", "lamb": "lamb", "salmon": "salmon",
    "tuna": "tuna", "paneer": "paneer", "tofu": "tofu", "turkey": "turkey",
}
MIN_INGREDIENTS = 3


def validate(recipe: dict) -> list[str]:
    ingredients = set(recipe.get("required", [])) | set(recipe.get("optional", []))
    issues: list[str] = []
    if len(ingredients) < MIN_INGREDIENTS:
        issues.append(f"fewer than {MIN_INGREDIENTS} parsed ingredients")
    title_words = recipe.get("title", "").lower().replace("-", " ").split()
    for word, canonical in PROTEINS.items():
        if word in title_words and canonical not in ingredients:
            issues.append(f"title protein '{word}' is absent from parsed ingredients")
            break
    return issues


def main() -> None:
    recipes = json.loads((ROOT / "data/recipes.json").read_text())
    invalid = {recipe["id"]: validate(recipe) for recipe in recipes}
    invalid = {recipe_id: issues for recipe_id, issues in invalid.items() if issues}
    report = {
        "summary": {"recipes": len(recipes), "valid": len(recipes) - len(invalid), "invalid": len(invalid)},
        "invalid": invalid,
    }
    (ROOT / "data/recipe-validation.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report["summary"], indent=2))


if __name__ == "__main__":
    main()
