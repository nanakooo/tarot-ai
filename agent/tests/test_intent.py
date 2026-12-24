"""用户问题路由和质量检查回归测试：不需要访问模型或安装后端框架。"""
import json
import unittest
from types import SimpleNamespace

from agent.app.intent import classify, resolve
from agent.app.quality import check_report, check_answer_style
from agent.app.ranking import best_topic
from agent.app.report import parse_report, as_text


class IntentTest(unittest.TestCase):
    def test_common_questions(self):
        for question, domain, intent in [
            ("我能不能抢到补货", "shopping", "outcome"),
            ("这次面试能通过吗", "career", "outcome"),
            ("他喜欢我吗", "relationship", "feelings"),
            ("前任为什么分手", "relationship", "reason"),
            ("要不要跳槽", "career", "choice"),
            ("考试该怎么准备", "study", "advice"),
            ("供应商能不能给店铺补货", "inventory", "outcome"),
            ("能不能补货", "general", "outcome"),
        ]:
            with self.subTest(question=question):
                result = classify(question)
                self.assertEqual((result.domain, result.intent), (domain, intent))

    def test_follow_up_and_topic_switch(self):
        self.assertEqual(classify("那下一步呢", "我能不能抢到补货").domain, "shopping")
        self.assertEqual(classify("面试会通过吗", "我能不能抢到补货").domain, "career")

    def test_initial_request_uses_structured_question(self):
        payload = SimpleNamespace(context=SimpleNamespace(question="能不能抢到补货", originalQuestion=""),
                                  messages=[SimpleNamespace(content="【本次抽牌结果】星币八")])
        self.assertEqual(resolve(payload).domain, "shopping")
        self.assertIn("消费者", resolve(payload).guidance)

    def test_uncovered_domain_does_not_force_unrelated_topic(self):
        rows = [("work", "补货工作落地"), ("money", "准备采购预算"), ("general", "专注练习")]
        self.assertEqual(best_topic("我能不能抢到补货", rows), "专注练习")
        self.assertTrue(best_topic("想跳槽", rows).startswith("工作参考"))


class QualityTest(unittest.TestCase):
    def setUp(self):
        self.context = {"deck": "tarot", "question": "我能不能抢到补货", "cards": [
            {"id": "minor-pentacles-8", "name": "星币八", "position": "此刻的指引", "isReversed": False}]}
        self.data = {"overview": "牌面更强调提前准备，而不是单纯依赖运气。",
                     "cards": [{"cardId": "minor-pentacles-8", "orientation": "upright",
                                "interpretation": "工匠专心刻制星币，象征练习和对细节的把握。"}],
                     "synthesis": "实际库存及其他买家的竞争无法通过牌面确定。",
                     "actions": ["提前关注官方补货通知。", "确认商品规格及支付方式。"],
                     "reflection": "除了结果，你能提前准备哪些事项？"}

    def parse(self):
        return parse_report(json.dumps(self.data, ensure_ascii=False), self.context)

    def test_valid_report(self):
        report = self.parse()
        self.assertFalse(check_report(report, "shopping"))
        self.assertIn("现实变量", as_text(report))

    def test_single_card_optional_duplicate(self):
        self.data["synthesis"] = self.data["overview"]
        report = self.parse()
        self.assertFalse(check_report(report, "shopping"))
        self.assertEqual(report["synthesis"], "")
        self.assertNotIn("现实变量", as_text(report))
        del self.data["synthesis"]
        self.assertEqual(self.parse()["synthesis"], "")

    def test_wrong_context_and_repetition(self):
        self.data["actions"] = ["你需要安排补货，梳理核心操作步骤。"]
        self.data["cards"][0]["interpretation"] = self.data["overview"]
        issues = check_report(self.parse(), "shopping")
        self.assertTrue(any("重复" in issue for issue in issues))
        self.assertTrue(any("消费者" in issue for issue in issues))


class AnswerStyleTest(unittest.TestCase):
    def test_avoid_evasive_conclusions(self):
        for text in ("牌面无法推断。", "没有明确答案。", "无法判断结果。"):
            self.assertTrue(check_answer_style(text))
        self.assertFalse(check_answer_style("牌面偏向顺利，象征性正向倾向约60–70%（非现实事件概率）；实际还取决于库存。"))
        self.assertFalse(check_answer_style("建议先查看官方物流进度，并核对收货地址。"))
