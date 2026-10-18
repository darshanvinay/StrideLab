#!/usr/bin/env python3
"""Convert TheMealDB or generic CSV/JSON recipe rows into PantryPath data.

Usage: python3 scripts/clean_recipes.py input.json
Generic rows accept title/name, ingredients (list, JSON/Python list string, or
newline/semicolon separated text), instructions/directions, and minutes.
To support another dataset, adapt load_rows() or adapt_row(); cleaning stays pure.
"""
from __future__ import annotations

import argparse
import ast
import csv
import html
import json
import random
import re
import unicodedata
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SYNONYMS = Path(__file__).with_name("synonyms.json")
DEFAULT_OUTPUT_DIR = ROOT / "data"
TOP_INGREDIENT_COUNT = 400
REPORT_SAMPLE_COUNT = 10
REPORT_RANDOM_SEED = 42
DEFAULT_MINUTES = 30
ESTIMATED_BASE_MINUTES = 10
ESTIMATED_MINUTES_PER_STEP = 5
EFFORT_THRESHOLDS = (5, 10, 16)
EFFORT_STEP_WEIGHT = 1
SPICE_THRESHOLDS = (1, 2, 4)
HEAVINESS_BASE = 1
HEAVINESS_THRESHOLDS = (1, 3, 5)
HEAVINESS_WEIGHTS = {"cream": 2, "butter": 1, "pasta": 2, "potato": 1,
                     "cheese": 2, "lettuce": -1, "spinach": -1,
                     "arugula": -1, "salad greens": -2}
SPICE_WEIGHTS = {"chili": 2, "cayenne": 3, "curry": 1}
STAPLE_NAMES = {"salt", "black pepper", "oil", "olive oil", "vegetable oil",
                "canola oil", "water", "sugar", "flour", "butter", "cumin",
                "paprika", "cinnamon", "oregano", "thyme", "rosemary",
                "turmeric", "cayenne pepper", "chili powder", "curry powder",
                "garlic powder", "onion powder", "ground coriander",
                "dried basil", "dried parsley", "dried cilantro"}
OPTIONAL_PATTERNS = (r"\bto taste\b", r"\boptional\b", r"\b(?:for\s+)?garnish(?:es|ing)?\b",
                     r"\bfor serving\b", r"\bto serve\b", r"\bas needed\b")
UNITS = {"cup", "cups", "tablespoon", "tablespoons", "tbsp", "tbs",
         "teaspoon", "teaspoons", "tsp", "pound", "pounds", "lb", "lbs",
         "ounce", "ounces", "oz", "gram", "grams", "g", "kilogram", "kg",
         "ml", "milliliter", "milliliters", "litre", "liter", "liters", "l",
         "clove", "cloves", "bunch", "bunches", "pinch", "pinches", "dash",
         "dashes", "can", "cans", "tin", "tins", "package", "packages",
         "packet", "packets", "slice", "slices", "sprig", "sprigs", "handful",
         "stick", "sticks", "piece", "pieces", "head", "heads", "stalk", "stalks"}
PREP_WORDS = {"minced", "chopped", "diced", "sliced", "fresh", "freshly",
              "large", "small", "medium", "finely", "roughly", "coarsely",
              "grated", "shredded", "peeled", "crushed", "trimmed", "washed",
              "rinsed", "drained", "divided", "softened", "melted", "beaten",
              "boneless", "skinless", "seeded", "deseeded", "cored", "cubed",
              "heaped", "heaping", "level", "about", "approximately",
              "headless", "shelled"}
PREP_PHRASES = ("at room temperature", "room temperature", "cut into pieces",
                "cut into cubes", "cut into chunks")
# Keep identity-bearing words such as dried, ground, canned, and cooked.
CATEGORY_TERMS = {
    "vegetable": {"onion", "garlic", "carrot", "tomato", "potato", "spinach",
                  "lettuce", "arugula", "salad greens", "cabbage", "broccoli", "pepper"},
    "protein": {"chicken", "beef", "pork", "fish", "salmon", "tuna", "egg", "tofu", "shrimp"},
    "dairy": {"milk", "cream", "butter", "cheese", "yogurt"},
    "grain": {"rice", "pasta", "flour", "bread", "oats", "noodle"},
    "legume": {"bean", "lentil", "chickpea"},
    "herb-spice": {"cilantro", "basil", "parsley", "cumin", "paprika", "cinnamon",
                   "oregano", "thyme", "rosemary", "turmeric", "cayenne", "chili", "curry", "coriander"},
}
CATEGORY_OVERRIDES = {"salt": "seasoning", "black pepper": "herb-spice", "water": "other",
                      "sugar": "baking", "oil": "fat", "olive oil": "fat",
                      "vegetable oil": "fat", "canola oil": "fat",
                      "chicken broth": "other", "beef broth": "other", "fish sauce": "other",
                      "green beans": "vegetable", "bean sprouts": "vegetable",
                      "chickpeas": "protein", "kidney beans": "protein", "black beans": "protein",
                      "chicken breast": "protein", "ground beef": "protein",
                      "salmon": "protein", "egg": "protein", "tofu": "protein",
                      "rice": "starch", "pasta": "starch", "potato": "starch",
                      "bread": "starch", "oats": "starch"}
DEFAULT_CATEGORY = "other"
TITLE_FIELDS = ("title", "name", "strMeal")
INGREDIENT_FIELDS = ("ingredients", "ingredient_lines")
STEP_FIELDS = ("directions", "instructions", "steps", "strInstructions")
MINUTE_FIELDS = ("minutes", "total_time", "totalTime", "cook_time", "cookTime")
EMPTY_VALUES = {"", "null", "none", "n/a", "nan"}
NUMBER_PATTERN = r"(?:\d+\s+\d+/\d+|\d+/\d+|\d+(?:\.\d+)?)"
QUANTITY_PATTERN = rf"^\s*{NUMBER_PATTERN}(?:\s*(?:-|–|to)\s*{NUMBER_PATTERN})?\s*"


@dataclass(frozen=True)
class RawRecipe:
    title: str
    ingredients: list[str]
    steps: list[str]
    minutes: int | None
    tags: list[str]
    source_id: str | None = None


def present(value: Any) -> bool:
    return value is not None and str(value).strip().lower() not in EMPTY_VALUES


def first(row: dict, keys: tuple[str, ...]) -> Any:
    return next((row[k] for k in keys if k in row and present(row[k])), None)


def string_list(value: Any) -> list[str]:
    if isinstance(value, list):
        if not all(isinstance(item, str) for item in value):
            raise ValueError("Expected a list of strings")
        return [html.unescape(item).replace("\xa0", " ").strip() for item in value if present(item)]
    if not present(value):
        return []
    if not isinstance(value, str):
        raise ValueError("Expected ingredient/instruction text or a list of strings")
    if value.lstrip().startswith("["):
        try:
            parsed = json.loads(value)
        except json.JSONDecodeError:
            parsed = ast.literal_eval(value)  # RecipeNLG CSV often stores Python list literals.
        if not isinstance(parsed, list):
            raise ValueError("Expected a list")
        return string_list(parsed)
    # Commas belong to ingredient prep descriptions, so they never split ingredients.
    return [part.strip() for part in re.split(r"[\r\n;]+", value) if present(part)]


def parse_minutes(value: Any) -> int | None:
    if not present(value) or isinstance(value, bool):
        return None
    text = str(value).strip().lower()
    if re.fullmatch(r"\d+(?:\.\d+)?", text):
        return max(1, round(float(text))) if float(text) > 0 else None
    iso = re.fullmatch(r"pt(?:(\d+)h)?(?:(\d+)m)?", text)
    if iso:
        total = int(iso[1] or 0) * 60 + int(iso[2] or 0)
        return total or None
    hours = re.search(r"(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b", text)
    mins = re.search(r"(\d+)\s*(?:minutes?|mins?|m)\b", text)
    total = round(float(hours[1]) * 60) if hours else 0
    total += int(mins[1]) if mins else 0
    return total or None


def adapt_row(row: dict) -> RawRecipe:
    title = first(row, TITLE_FIELDS)
    if not isinstance(title, str) or not title.strip():
        raise ValueError("Missing recipe title")
    if any(re.fullmatch(r"strIngredient\d+", key) for key in row):
        keys = sorted((k for k in row if re.fullmatch(r"strIngredient\d+", k)),
                      key=lambda k: int(k.removeprefix("strIngredient")))
        ingredients = []
        for key in keys:
            if present(row[key]):
                measure = row.get(key.replace("Ingredient", "Measure"))
                ingredients.append(f"{measure if present(measure) else ''} {row[key]}".strip())
    else:
        ingredients = string_list(first(row, INGREDIENT_FIELDS))
    steps = string_list(first(row, STEP_FIELDS))
    # A prose paragraph is approximated as sentence-sized steps when no step list exists.
    if len(steps) == 1:
        steps = [s.strip() for s in re.split(r"(?<=[.!?])\s+", steps[0]) if s.strip()]
    tags = row.get("tags", row.get("strTags"))
    tags = string_list(tags) if isinstance(tags, list) else [t.strip() for t in str(tags or "").split(",") if t.strip()]
    # A source ID is optional; retain it when supplied so metadata can reliably
    # join to recipes with duplicate titles.
    source_id = row.get("id")
    return RawRecipe(html.unescape(title).replace("\xa0", " ").strip(), ingredients, steps, parse_minutes(first(row, MINUTE_FIELDS)), tags,
                     str(source_id).strip() if present(source_id) else None)


def load_rows(path: Path) -> list[dict]:
    with path.open(encoding="utf-8-sig", newline="") as handle:
        if path.suffix.lower() == ".csv":
            rows = list(csv.DictReader(handle))
        else:
            payload = json.load(handle)
            rows = payload.get("meals", payload.get("recipes")) if isinstance(payload, dict) else payload
    if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
        raise ValueError("Input must be an array of recipe objects, a meals/recipes wrapper, or CSV")
    return rows


def normalize_text(text: str) -> str:
    # Insert a space before Unicode fractions so 1½ becomes 1 1/2, not 11/2.
    text = re.sub(r"(?<=\d)([¼½¾⅐⅑⅒⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])", r" \1", text)
    return unicodedata.normalize("NFKC", text).lower().replace("⁄", "/")


def canonical_name(line: str, synonyms: dict[str, str]) -> str:
    text = normalize_text(line)
    text = re.sub(r"\([^)]*\)", " ", text)
    # Dataset alternatives are approximated by their first choice.
    text = re.split(r"\s+or\s+", text)[0]
    for pattern in OPTIONAL_PATTERNS:
        text = re.sub(pattern, " ", text)
    for phrase in PREP_PHRASES:
        text = text.replace(phrase, " ")
    # Comma suffixes normally describe preparation rather than ingredient identity.
    text = text.split(",", 1)[0]
    text = re.sub(QUANTITY_PATTERN, "", text)
    tokens = re.findall(r"[a-z]+", text.replace("-", " "))
    while tokens and (tokens[0] in UNITS or tokens[0] in PREP_WORDS or tokens[0] == "of"):
        tokens.pop(0)
    text = " ".join(token for token in tokens if token not in PREP_WORDS)
    seen = set()
    while text in synonyms:
        if text in seen:
            raise ValueError(f"Synonym cycle at {text!r}")
        seen.add(text)
        text = synonyms[text]
    return text


def load_synonyms(path: Path) -> dict[str, str]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in payload.items()):
        raise ValueError("Synonyms must be a JSON object mapping names to canonical names")
    result = {normalize_text(k).strip(): normalize_text(v).strip() for k, v in payload.items()}
    for key, value in result.items():
        if not re.fullmatch(r"[a-z]+(?: [a-z]+)*", key) or not re.fullmatch(r"[a-z]+(?: [a-z]+)*", value):
            raise ValueError("Synonym keys and values must be nonempty, lowercase ingredient names")
        canonical_name(key, result)  # Reject cycles even in unused entries.
    return result


def ingredient_id(name: str) -> str:
    return name.replace(" ", "_")


def contains_term(text: str, term: str) -> bool:
    return re.search(r"\b" + re.escape(term) + r"(?:s|es)?\b", text) is not None


def title_mentions(title: str, name: str, synonyms: dict[str, str]) -> bool:
    # Match synonyms inside titles as well as whole ingredient lines.
    alternatives = {name} | {alias for alias in synonyms if canonical_name(alias, synonyms) == name}
    return any(contains_term(title, alias) for alias in alternatives)


def score_level(score: int, thresholds: tuple[int, ...]) -> int:
    return sum(score >= threshold for threshold in thresholds)


def category(name: str) -> str:
    if name in CATEGORY_OVERRIDES:
        return CATEGORY_OVERRIDES[name]
    return next((cat for cat, terms in CATEGORY_TERMS.items()
                 if any(contains_term(name, term) for term in terms)), DEFAULT_CATEGORY)


def clean_recipes(rows: list[dict], synonyms: dict[str, str], top_count: int = TOP_INGREDIENT_COUNT) -> tuple[list[dict], list[dict], dict]:
    if top_count < 1:
        raise ValueError("top_count must be positive")
    candidates = []
    invalid = 0
    for row in rows:
        try:
            raw = adapt_row(row)
            names: dict[str, bool] = {}
            title = canonical_name(raw.title, synonyms)
            for line in raw.ingredients:
                name = canonical_name(line, synonyms)
                if not name:
                    raise ValueError("Ingredient became empty after cleaning")
                optional = any(re.search(pattern, line.lower()) for pattern in OPTIONAL_PATTERNS)
                # Every source ingredient blocks eligibility unless the source explicitly marks it optional.
                required = not optional
                # If repeated, one required occurrence makes the ingredient required.
                names[name] = names.get(name, False) or required
            if not names or not any(names.values()):
                raise ValueError("Recipe has no required ingredients")
            candidates.append((raw, names))
        except (ValueError, TypeError, SyntaxError):
            # Skip the entire malformed recipe rather than silently lose an ingredient.
            invalid += 1
    # Count recipe presence, not repeated mentions; ties break alphabetically.
    frequency = Counter(name for _, names in candidates for name in names)
    retained = set(sorted(frequency, key=lambda name: (-frequency[name], name))[:top_count])
    recipes = []
    used = set()
    filtered = 0
    emitted_ids = set()
    for raw, names in candidates:
        if any(required and name not in retained for name, required in names.items()):
            filtered += 1
            continue
        names = {name: required for name, required in names.items() if name in retained}
        used.update(names)
        required = [ingredient_id(name) for name, needed in names.items() if needed]
        optional = [ingredient_id(name) for name, needed in names.items() if not needed]
        # Scores describe all retained ingredients, including optional additions.
        spice = sum(weight for term, weight in SPICE_WEIGHTS.items() if any(contains_term(n, term) for n in names))
        heaviness = HEAVINESS_BASE + sum(weight for term, weight in HEAVINESS_WEIGHTS.items() if any(contains_term(n, term) for n in names))
        effort = len(required) + EFFORT_STEP_WEIGHT * len(raw.steps)
        minutes = raw.minutes or (ESTIMATED_BASE_MINUTES + ESTIMATED_MINUTES_PER_STEP * len(raw.steps) if raw.steps else DEFAULT_MINUTES)
        # Source order supplies unique IDs even when source titles/IDs repeat.
        recipe_id = raw.source_id or f"recipe-{len(recipes) + 1:06d}"
        if recipe_id in emitted_ids:
            recipe_id = f"{recipe_id}-{len(recipes) + 1:06d}"
        emitted_ids.add(recipe_id)
        core = [ingredient_id(name) for name, needed in names.items()
                if needed and title_mentions(title, name, synonyms)]
        recipes.append({"id": recipe_id, "title": raw.title,
                        "required": required, "optional": optional, "core": core, "minutes": minutes,
                        "spice": score_level(spice, SPICE_THRESHOLDS),
                        "heaviness": score_level(heaviness, HEAVINESS_THRESHOLDS),
                        "effort": score_level(effort, EFFORT_THRESHOLDS),
                        "tags": sorted(set(raw.tags))})
    # Emit only referenced ingredients; fewer than the cap is expected after filtering.
    ingredients = [{"id": ingredient_id(name), "category": category(name), "isStaple": name in STAPLE_NAMES}
                   for name in sorted(used)]
    report = {"recipes_read": len(rows), "invalid_recipes": invalid,
              "recipes_dropped_by_vocabulary": filtered, "recipes_kept": len(recipes),
              "unique_ingredients_before_filter": len(frequency), "ingredients_kept": len(ingredients)}
    return recipes, ingredients, report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("--synonyms", type=Path, default=DEFAULT_SYNONYMS)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    parser.add_argument("--top-ingredients", type=int, default=TOP_INGREDIENT_COUNT)
    parser.add_argument("--seed", type=int, default=REPORT_RANDOM_SEED)
    args = parser.parse_args()
    try:
        recipes, ingredients, report = clean_recipes(load_rows(args.input), load_synonyms(args.synonyms), args.top_ingredients)
    except (OSError, ValueError, TypeError) as error:
        parser.exit(1, f"Error: {error}\n")
    args.output_dir.mkdir(parents=True, exist_ok=True)
    for filename, data in (("recipes.json", recipes), ("ingredients.json", ingredients)):
        (args.output_dir / filename).write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))
    print(f"\nRandom cleaned recipes (seed={args.seed}):")
    print(json.dumps(random.Random(args.seed).sample(recipes, min(REPORT_SAMPLE_COUNT, len(recipes))), indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
