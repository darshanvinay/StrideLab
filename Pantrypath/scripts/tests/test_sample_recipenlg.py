import csv
import importlib.util
from pathlib import Path
import sys
import tempfile
import unittest


SCRIPT = Path(__file__).resolve().parents[1] / "sample_recipenlg.py"
spec = importlib.util.spec_from_file_location("sample_recipenlg", SCRIPT)
sampler = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = sampler
spec.loader.exec_module(sampler)


class RecipeNlgSamplerTests(unittest.TestCase):
    def write_source(self, path: Path, include_all_columns=True):
        fields = ["title", "ingredients", "directions", "source", "NER", "site"] if include_all_columns else ["title"]
        with path.open("w", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=fields)
            writer.writeheader()
            for number in range(12):
                row = {"title": f"Recipe {number}", "ingredients": "['egg']", "directions": "['Cook']",
                       "source": "Gathered" if number % 2 == 0 else "Recipes1M", "NER": "['egg']", "site": "www.example.test"}
                writer.writerow({key: value for key, value in row.items() if key in fields})

    def test_sample_is_reproducible_and_filters_gathered_rows(self):
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            source = folder / "source.csv"
            first, second = folder / "first.csv", folder / "second.csv"
            self.write_source(source)
            self.assertEqual(sampler.sample_recipenlg(source, first, 3, "seed", True), (12, 3))
            sampler.sample_recipenlg(source, second, 3, "seed", True)
            self.assertEqual(first.read_text(), second.read_text())
            with first.open(newline="") as handle:
                rows = list(csv.DictReader(handle))
            self.assertEqual(len(rows), 3)
            self.assertTrue(all(row["source"] == "Gathered" for row in rows))

    def test_all_sources_and_schema_errors(self):
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            source, output = folder / "source.csv", folder / "sample.csv"
            self.write_source(source)
            sampler.sample_recipenlg(source, output, 20, "seed", False)
            with output.open(newline="") as handle:
                self.assertEqual(len(list(csv.DictReader(handle))), 12)
            invalid = folder / "invalid.csv"
            self.write_source(invalid, include_all_columns=False)
            with self.assertRaisesRegex(ValueError, "ingredients"):
                sampler.sample_recipenlg(invalid, output, 1, "seed", True)
            with self.assertRaisesRegex(ValueError, "positive"):
                sampler.sample_recipenlg(source, output, 0, "seed", True)


if __name__ == "__main__":
    unittest.main()
