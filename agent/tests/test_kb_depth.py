"""离线校验新版专业词库与案例库，不需要模型或第三方依赖。"""
import json
import unittest
from pathlib import Path
from types import SimpleNamespace

from agent.app.intent import classify
from agent.app.reading_cases import CASES, case_prompt, select_case
from agent.app.tarot_profiles import PROFILES, direction_note


ROOT = Path(__file__).resolve().parents[2]
SEED = json.loads((ROOT / "knowledge/cards_seed.json").read_text(encoding="utf-8"))["cards"]


def context(ids, reversed_flags=None, deck="tarot", layout="timeline"):
    flags = reversed_flags or [False] * len(ids)
    return SimpleNamespace(deck=deck, layout=layout, cards=[
        SimpleNamespace(id=id, isReversed=flag) for id, flag in zip(ids, flags)])


class KnowledgeDepthTest(unittest.TestCase):
    def test_all_78_cards_covered_without_duplicate_meaning(self):
        self.assertEqual(set(PROFILES), {row["card_id"] for row in SEED if row["deck"] == "tarot"})
        self.assertEqual(len(PROFILES), 78)
        for card_id, profile in PROFILES.items():
            with self.subTest(card_id=card_id):
                self.assertNotEqual(profile.upright, profile.reversed)
                self.assertGreater(len(profile.boundary), 7)
                self.assertIn(profile.upright, direction_note(card_id, False))
                self.assertIn(profile.reversed, direction_note(card_id, True))
                self.assertNotIn(profile.upright, direction_note(card_id, True))
        self.assertEqual(direction_note("len-1", False), "")

    def test_case_metadata_is_valid_and_findable(self):
        known = {(row["deck"], row["card_id"]) for row in SEED}
        self.assertEqual(len({case.id for case in CASES}), len(CASES))
        for case in CASES:
            with self.subTest(case=case.id):
                self.assertTrue(all((case.deck, card_id) in known for card_id, _ in case.cards))
                self.assertTrue(all(direction in ({"upright", "reversed"} if case.deck == "tarot" else {"none"})
                                    for _, direction in case.cards))
                self.assertLess(len(case.example()), 450)
                ctx = context([id for id, _ in case.cards], [d == "reversed" for _, d in case.cards],
                              case.deck, case.layout)
                question = case.questions[0]
                self.assertEqual((classify(question).domain, classify(question).intent), (case.domain, case.intent))
                self.assertEqual(select_case(ctx, classify(question), question).id, case.id)

    def test_restocks_use_direction_specific_case(self):
        q = "我能不能抢到补货"
        reading = classify(q)
        self.assertEqual(select_case(context(["minor-pentacles-8"]), reading, q).id, "shopping-restock-p8-u")
        self.assertEqual(select_case(context(["minor-pentacles-8"], [True]), reading, q).id, "shopping-restock-p8-r")
        p = case_prompt(context(["minor-pentacles-8"]), reading, q)
        self.assertIn("官方补货提醒", p)
        self.assertIn("不得逐字照抄", p)

    def test_no_unrelated_case_or_wrong_layout(self):
        q = "我能不能抢到补货"
        for ctx in [context(["major-0"]), context(["minor-pentacles-8"], deck="lenormand"),
                    context(["minor-pentacles-8"], layout="career")]:
            self.assertIsNone(select_case(ctx, classify(q), q))
        q = "考试能通过吗"
        self.assertEqual(select_case(context(["minor-pentacles-8"]), classify(q), q).id, "study-exam-p8-u")
        self.assertIsNone(select_case(context(["minor-pentacles-8"], [True]), classify(q), q))

    def test_multi_card_order_and_direction_must_match(self):
        q = "工作太累该怎么办"
        ids = ["minor-pentacles-3", "minor-wands-10", "major-14"]
        self.assertIsNotNone(select_case(context(ids, layout="career"), classify(q), q))
        self.assertIsNone(select_case(context(ids[::-1], layout="career"), classify(q), q))
        self.assertIsNone(select_case(context(ids, [True, False, False], layout="career"), classify(q), q))

