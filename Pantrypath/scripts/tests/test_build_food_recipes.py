import csv
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "build_food_recipes.py"
spec = importlib.util.spec_from_file_location("build_food_recipes", SCRIPT)
builder = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = builder
spec.loader.exec_module(builder)


class FoodRecipeBuilderTests(unittest.TestCase):
    def test_builds_id_keyed_metadata_from_image_backed_food_com_rows(self):
        fields = ["RecipeId", "Name", "Images", "RecipeIngredientParts", "RecipeIngredientQuantities",
                  "RecipeInstructions", "TotalTime", "Keywords", "RecipeCategory", "Description"]
        rows = [
            {"RecipeId": "1", "Name": "Fast Indian Eggs", "Images": 'c("https://images.test/one.jpg")',
             "RecipeIngredientParts": 'c("eggs", "salt")', "RecipeIngredientQuantities": 'c("2", "")',
             "RecipeInstructions": 'c("Cook eggs.", "Serve.")', "TotalTime": "PT10M",
             "Keywords": 'c("Indian", "< 30 Mins")', "RecipeCategory": "Breakfast", "Description": "A quick breakfast."},
            {"RecipeId": "2", "Name": "No Photo", "Images": "character(0)",
             "RecipeIngredientParts": 'c("egg")', "RecipeIngredientQuantities": 'c("1")',
             "RecipeInstructions": 'c("Cook.")', "TotalTime": "PT5M", "Keywords": "character(0)",
             "RecipeCategory": "Breakfast", "Description": ""},
        ]
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "recipes.csv"
            with source.open("w", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=fields)
                writer.writeheader()
                writer.writerows(rows)
            report = builder.build_catalog(source, root / "data", catalog_size=10, candidate_size=10, top_ingredients=10)
            recipes = json.loads((root / "data" / "recipes.json").read_text())
            metadata = json.loads((root / "data" / "recipe-meta.json").read_text())
        self.assertEqual(report["recipes_emitted"], 1)
        self.assertEqual(recipes[0]["id"], "food-1")
        self.assertEqual(metadata["food-1"]["cuisine"], "Indian")
        self.assertEqual(metadata["food-1"]["image"], "https://images.test/one.jpg")
        self.assertEqual(metadata["food-1"]["steps"], ["Cook eggs.", "Serve."])
        self.assertEqual(metadata["food-1"]["sourceUrl"], "https://www.food.com/recipe/fast-indian-eggs-1")

    def test_decodes_entities_and_repairs_prawn_curry(self):
        row = {
            "RecipeId": "448834", "Name": "Prawn Curry &amp; Rice", "Images": 'c("https://images.test/prawn.jpg")',
            "RecipeIngredientParts": 'c("green prawns", "onion")',
            "RecipeIngredientQuantities": 'c("1 lb", "1")',
            "RecipeInstructions": 'c("Cook &amp; serve&#39;.")', "TotalTime": "PT20M",
            "Keywords": 'c("Indian")', "RecipeCategory": "Curries",
            "Description": "Delicious&hellip;&nbsp;really",
        }
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "recipes.csv"
            with source.open("w", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=row.keys())
                writer.writeheader(); writer.writerow(row)
            builder.build_catalog(source, root / "data", catalog_size=1, candidate_size=1, top_ingredients=20)
            recipe = json.loads((root / "data" / "recipes.json").read_text())[0]
            metadata = json.loads((root / "data" / "recipe-meta.json").read_text())["food-448834"]
        self.assertIn("shrimp", recipe["required"])
        self.assertIn("rice", recipe["required"])
        self.assertEqual(metadata["description"], "Delicious… really")
        self.assertEqual(metadata["steps"], ["Cook & serve'."])

    def test_r_vectors_and_cuisine_defaults(self):
        self.assertEqual(builder.r_values('c("one", "two")'), ["one", "two"])
        self.assertEqual(builder.r_values("character(0)"), [])
        self.assertEqual(builder.cuisine_for(["European"]), "International")
        self.assertEqual(builder.cuisine_for(["Chinese", "Asian"]), "Chinese")

    def test_catalog_reserves_specific_cuisines(self):
        recipes = [{"id": "a"}, {"id": "b"}, {"id": "c"}, {"id": "d"}]
        metadata = {"a": {"cuisine": "International"}, "b": {"cuisine": "Italian"},
                    "c": {"cuisine": "Chinese"}, "d": {"cuisine": "International"}}
        self.assertEqual([recipe["id"] for recipe in builder.select_catalog(recipes, metadata, 3)], ["c", "b", "a"])


if __name__ == "__main__":
    unittest.main()
