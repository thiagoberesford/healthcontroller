"""Testes do gerador de guias Treinus (scripts/treinus_guide_fix.py).

Executar a partir de backend/:
  .venv/bin/python tests/test_treinus_guide_fix.py
"""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import treinus_guide_fix as tgf  # noqa: E402


def blocks_of(steps):
    return [s for s in steps if s.get("type") == "fields"]


class TestGuideStepsTime(unittest.TestCase):
    """Treino por tempo equivalente ao exemplo real da Treinus (externalId 32211068)."""

    DETAIL = {
        "List": [
            {"SegmentType": 1501, "TimeMax": 300},
            {
                "SegmentType": 1500,
                "Repetitions": 2,
                "Steps": [
                    {"TimeMax": 240, "SummaryText": "Correr"},
                    {"TimeMax": 120, "SummaryText": "Caminhar"},
                ],
            },
            {"SegmentType": 1506, "TimeMax": 300},
        ]
    }

    def test_counts_13_steps_6_blocks(self):
        steps = tgf.guide_steps(self.DETAIL)
        self.assertEqual(len(steps), 13)
        self.assertEqual(len(blocks_of(steps)), 6)

    def test_blocks_match_treinus_fields(self):
        for b in blocks_of(tgf.guide_steps(self.DETAIL)):
            self.assertTrue(b["createManualLap"])
            self.assertEqual(b["trigger"]["type"], "stepDuration")
            self.assertEqual(
                b["fields"],
                [
                    {"type": "pace"},
                    {"type": "distance", "window": "step"},
                    {"type": "stepDurationCountdown", "value": b["trigger"]["value"]},
                ],
            )
            # o campo pace não tem título "Atual" (igual à guia real da Treinus)
            self.assertNotIn("title", b["fields"][0])

    def test_final_notification(self):
        steps = tgf.guide_steps(self.DETAIL)
        self.assertEqual(steps[-1]["fields"][0]["value"],
                         "Parabéns pela conclusão da atividade.\n#treinus")


class TestDistanceSteps(unittest.TestCase):
    def test_1km_step_generates_stepdistance_1000(self):
        detail = {"List": [
            {"SegmentType": 1500, "Repetitions": 1, "Steps": [
                {"DistanceMax": 1, "DistanceUnit": "km", "SummaryText": "Corrida"},
            ]},
        ]}
        (b,) = blocks_of(tgf.guide_steps(detail))
        self.assertEqual(b["trigger"], {"type": "stepDistance", "value": 1000.0})
        self.assertEqual(b["fields"][-1], {"type": "stepDistanceCountdown", "value": 1000.0})
        self.assertEqual(b["fields"][0], {"type": "pace"})

    def test_800m_step_generates_stepdistance_800(self):
        detail = {"List": [
            {"SegmentType": 1500, "Repetitions": 1, "Steps": [
                {"DistanceMax": 800, "DistanceUnit": "m", "SummaryText": "Corrida"},
            ]},
        ]}
        (b,) = blocks_of(tgf.guide_steps(detail))
        self.assertEqual(b["trigger"], {"type": "stepDistance", "value": 800.0})

    def test_distance_m_defaults_to_meters(self):
        self.assertEqual(tgf._distance_m({"DistanceMax": 400}), 400.0)
        self.assertEqual(tgf._distance_m({"DistanceMin": 2, "DistanceUnit": "km"}), 2000.0)
        self.assertEqual(tgf._distance_m({}), 0.0)


class TestWarmupDistance(unittest.TestCase):
    def test_1_5km_warmup_notif_and_trigger(self):
        detail = {"List": [
            {"SegmentType": 1501, "DistanceMax": 1.5, "DistanceUnit": "km",
             "DetailBriefing": "Solto"},
        ]}
        steps = tgf.guide_steps(detail)
        notif = steps[0]
        self.assertEqual(notif["type"], "notification")
        self.assertEqual(notif["fields"][0]["value"], "Aquecer 1.5 km\nSolto")
        block = steps[1]
        self.assertEqual(block["trigger"], {"type": "stepDistance", "value": 1500.0})


class TestIsolatedSegments(unittest.TestCase):
    def test_isolated_segment_emits_single_step(self):
        detail = {"List": [
            {"SegmentType": 1502, "TimeMax": 600, "SummaryText": "Corrida livre"},
        ]}
        steps = tgf.guide_steps(detail)
        self.assertEqual(len(blocks_of(steps)), 1)
        self.assertIn("Corrida livre", steps[0]["fields"][0]["value"])


if __name__ == "__main__":
    unittest.main()
