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
        self.assertEqual(tgf._distance_m({"DistanceMin": 2, "DistanceMinUnit": "km"}), 2000.0)
        self.assertEqual(tgf._distance_m({}), 0.0)

    def test_distance_m_milha(self):
        # unidade real usada pela Treinus (ex.: teste de 1 milha em 31/12)
        self.assertAlmostEqual(tgf._distance_m({"DistanceMax": 1, "DistanceMaxUnit": "milha"}), 1609.344)
        self.assertAlmostEqual(tgf._distance_m({"DistanceMin": 1, "DistanceMinUnit": "mile"}), 1609.344)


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


class TestTargetPace(unittest.TestCase):
    """PaceMin/PaceMax da Treinus (s/km) -> targetPace em m/s, como na app Suunto."""

    def test_target_pace_s_per_km(self):
        # valores reais do plano de 24/12: PaceMin 368.3392, PaceMax 318.1111 s/km
        seg = {"PaceMin": 368.3392, "PaceMinUnit": "s/km",
               "PaceMax": 318.1111, "PaceMaxUnit": "s/km"}
        t = tgf._target_pace(seg)
        self.assertEqual(t["type"], "targetPace")
        self.assertEqual(t["title"], "target")
        self.assertAlmostEqual(t["min"], 1000.0 / 368.3392)   # ~2.715 m/s (lado lento)
        self.assertAlmostEqual(t["max"], 1000.0 / 318.1111)   # ~3.144 m/s (lado rápido)
        self.assertAlmostEqual(t["value"], 2000.0 / (368.3392 + 318.1111))

    def test_target_pace_min_per_km(self):
        # 4:30-5:00 /km como no exemplo da app -> min 3.3333, max 3.7037 m/s
        seg = {"PaceMin": 5.0, "PaceMinUnit": "min/km",
               "PaceMax": 4.5, "PaceMaxUnit": "min/km"}
        t = tgf._target_pace(seg)
        self.assertAlmostEqual(t["min"], 1000.0 / 300.0)
        self.assertAlmostEqual(t["max"], 1000.0 / 270.0)
        self.assertAlmostEqual(t["value"], 1000.0 / 285.0)

    def test_target_pace_in_block_fields(self):
        detail = {"List": [
            {"SegmentType": 1500, "Repetitions": 1, "Steps": [
                {"DistanceMax": 0.2, "DistanceMaxUnit": "km", "SummaryText": "Tiro",
                 "PaceMin": 270.0, "PaceMinUnit": "s/km",
                 "PaceMax": 260.0, "PaceMaxUnit": "s/km"},
            ]},
        ]}
        (b,) = blocks_of(tgf.guide_steps(detail))
        self.assertEqual(b["trigger"], {"type": "stepDistance", "value": 200.0})
        self.assertEqual(b["fields"][0]["type"], "targetPace")
        self.assertAlmostEqual(b["fields"][0]["max"], 1000.0 / 260.0)
        self.assertAlmostEqual(b["fields"][0]["min"], 1000.0 / 270.0)
        self.assertEqual(b["fields"][1], {"type": "pace"})
        self.assertEqual(b["fields"][-1], {"type": "stepDistanceCountdown", "value": 200.0})

    def test_no_pace_no_target(self):
        self.assertIsNone(tgf._target_pace({"TimeMax": 600}))
        (b,) = blocks_of(tgf.guide_steps({"List": [
            {"SegmentType": 1501, "TimeMax": 300},
        ]}))
        self.assertEqual(b["fields"][0], {"type": "pace"})


if __name__ == "__main__":
    unittest.main()
