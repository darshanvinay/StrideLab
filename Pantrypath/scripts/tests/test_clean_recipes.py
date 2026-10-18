import csv
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "clean_recipes.py"
spec = importlib.util.spec_from_file_location("clean_recipes", SCRIPT)
cleaner = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = cleaner
spec.loader.exec_module(cleaner)


class CleanerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.synonyms = cleaner.load_synonyms(SCRIPT.with_name("synonyms.json"))

    def test_canonical_names(self):
        examples = {
            "2 cloves garlic, minced": "garlic",
            "1½ cups all-purpose flour": "flour",
            "2 (400 g) cans tomatoes, drained": "tomato",
            "1–2 tbsp extra virgin olive oil": "olive oil",
            "3 fresh scallions, chopped": "green onion",
            "1 tsp coriander powder": "ground coriander",
            "fresh coriander": "cilantro",
            "salt to taste": "salt",
            "cilantro for garnish": "cilantro",
            "1 tbsp dried basil": "dried basil",
        }
        for raw, expected in examples.items():
            with self.subTest(raw=raw):
                self.assertEqual(cleaner.canonical_name(raw, self.synonyms), expected)

    def test_themealdb_and_minutes(self):
        row = {"strMeal": "Eggs", "strIngredient1": "Eggs", "strMeasure1": "2",
               "strIngredient2": "Salt", "strMeasure2": "to taste",
               "strIngredient3": "", "strIngredient10": "Butter", "strMeasure10": "1 tbsp",
               "strInstructions": "Mix. Cook.", "strTags": "Breakfast,Quick"}
        recipes, ingredients, _ = cleaner.clean_recipes([row], self.synonyms)
        recipe = recipes[0]
        self.assertEqual(recipe["required"], ["egg", "butter"])
        self.assertEqual(recipe["optional"], ["salt"])
        self.assertEqual(recipe["minutes"], 20)
        self.assertTrue(next(i for i in ingredients if i["id"] == "butter")["isStaple"])
        for value, expected in [("PT1H15M", 75), ("1 hour 20 minutes", 80), (25, 25), (None, None)]:
            self.assertEqual(cleaner.parse_minutes(value), expected)

    def test_title_optional_and_duplicate_precedence(self):
        row = {"title": "Scallion egg bowl", "ingredients":
               ["egg"] * 8 + ["green onions", "salt to taste", "egg for garnish", "parsley"]}
        recipes, _, _ = cleaner.clean_recipes([row], self.synonyms)
        self.assertEqual(recipes[0]["required"], ["egg", "green_onion", "parsley"])
        self.assertEqual(recipes[0]["optional"], ["salt"])

    def test_frequency_after_synonyms_and_required_filter(self):
        rows = [{"title": "A", "ingredients": ["egg", "scallions"]},
                {"title": "B", "ingredients": ["eggs", "green onion", "salt to taste"]},
                {"title": "C", "ingredients": ["egg", "truffle"]}]
        recipes, ingredients, report = cleaner.clean_recipes(rows, self.synonyms, 2)
        self.assertEqual([r["title"] for r in recipes], ["A", "B"])
        self.assertEqual({i["id"] for i in ingredients}, {"egg", "green_onion"})
        self.assertEqual(recipes[1]["optional"], [])
        self.assertEqual(report["recipes_dropped_by_vocabulary"], 1)

    def test_scores_and_schema(self):
        rows = [{"title": "Spicy pasta", "ingredients": ["pasta", "cream", "butter", "chili", "cayenne"],
                 "directions": ["Boil", "Mix", "Serve"], "minutes": 25},
                {"title": "Salad", "ingredients": ["lettuce", "arugula"]}]
        recipes, ingredients, _ = cleaner.clean_recipes(rows, self.synonyms)
        self.assertEqual((recipes[0]["spice"], recipes[0]["heaviness"], recipes[0]["effort"]), (3, 3, 1))
        self.assertEqual(recipes[1]["heaviness"], 0)
        ids = {i["id"] for i in ingredients}
        for recipe in recipes:
            self.assertEqual(set(recipe), {"id", "title", "required", "optional", "core", "minutes", "spice", "heaviness", "effort", "tags"})
            self.assertTrue(set(recipe["required"] + recipe["optional"]) <= ids)
            self.assertFalse(set(recipe["required"]) & set(recipe["optional"]))
        for ingredient in ingredients:
            self.assertEqual(set(ingredient), {"id", "category", "isStaple"})

    def test_invalid_rows_and_empty_input(self):
        rows = [{"title": "Bad", "ingredients": ["2 tbsp"]}, {"ingredients": ["egg"]}]
        recipes, ingredients, report = cleaner.clean_recipes(rows, self.synonyms)
        self.assertEqual((recipes, ingredients, report["invalid_recipes"]), ([], [], 2))
        self.assertEqual(cleaner.clean_recipes([], self.synonyms)[0], [])
        with self.assertRaises(ValueError):
            cleaner.clean_recipes([], self.synonyms, 0)

    def test_csv_and_json_cli(self):
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            csv_path = folder / "recipes.csv"
            with csv_path.open("w", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=["title", "ingredients", "directions"])
                writer.writeheader()
                writer.writerow({"title": "Egg bowl", "ingredients": "['2 eggs', 'salt to taste']", "directions": '["Mix", "Cook"]'})
            json_path = folder / "recipes.json"
            json_path.write_text(json.dumps({"meals": [{"strMeal": "Egg bowl", "strIngredient1": "Eggs", "strMeasure1": "2"}]}))
            for path in (csv_path, json_path):
                output = folder / path.suffix[1:]
                result = subprocess.run([sys.executable, str(SCRIPT), str(path), "--output-dir", str(output)], capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn('"recipes_kept": 1', result.stdout)
                self.assertEqual(json.loads((output / "recipes.json").read_text())[0]["required"], ["egg"])
                self.assertTrue((output / "ingredients.json").exists())


if __name__ == "__main__":
    unittest.main()
