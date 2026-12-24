"""报告解析的离线测试，不依赖 FastAPI、LangChain 或真实模型。"""
import json
import unittest

from agent.app import guard
from agent.app.report import as_text, is_plain_text, parse_report


CONTEXT = {"deck": "tarot", "question": "下一步怎么做", "originalQuestion": "如何面对工作变化？", "cards": [
    {"id": "a", "name": "愚者", "position": "过去", "isReversed": True},
    {"id": "b", "name": "魔术师", "position": "现在", "isReversed": False},
    {"id": "c", "name": "女祭司", "position": "未来", "isReversed": False},
]}


def response():
    return {"overview": "可以先盘点手头的选择。", "cards": [
        {"cardId": "b", "orientation": "upright", "interpretation": "盘点现有资源。"},
        {"cardId": "a", "orientation": "reversed", "interpretation": "避免匆忙承诺。"},
        {"cardId": "c", "orientation": "upright", "interpretation": "留出反思时间。"},
    ], "synthesis": "从犹豫走向有准备的行动。", "actions": ["列出两个可行选项。"], "reflection": "哪些信息仍然缺失？"}


class ReportTest(unittest.TestCase):
    def test_canonical_order_and_text(self):
        report = parse_report('```json\n' + json.dumps(response(), ensure_ascii=False) + '\n```', CONTEXT)
        self.assertEqual([c["cardId"] for c in report["cards"]], ["a", "b", "c"])
        self.assertEqual(report["question"], CONTEXT["originalQuestion"])
        text = as_text(report)
        self.assertIn("过去 · 愚者 · 逆位", text)
        self.assertIn("行动建议", text)
        self.assertFalse(guard.check_reply(text, CONTEXT["cards"], deck="tarot"))

    def test_reject_invalid_fields_cards_and_directions(self):
        for change in (
            lambda data: data.update(actions=[]),
            lambda data: data.update(overview=123),
            lambda data: data.update(cards=data["cards"][:2]),
            lambda data: data["cards"][0].update(cardId="unknown"),
            lambda data: data["cards"][0].update(cardId="a"),
            lambda data: data["cards"][0].update(orientation="reversed"),
            lambda data: data["cards"][0].update(interpretation="   "),
        ):
            with self.subTest(change=change):
                data = response()
                change(data)
                with self.assertRaises(ValueError):
                    parse_report(json.dumps(data), CONTEXT)

    def test_lenormand_does_not_show_direction(self):
        context = {"deck": "lenormand", "cards": [{"id": "len-1", "name": "骑士", "position": "此刻的讯息", "isReversed": False}]}
        data = response()
        data["cards"] = [{"cardId": "len-1", "orientation": "none", "interpretation": "留意近期的新消息。"}]
        text = as_text(parse_report(json.dumps(data), context))
        self.assertNotIn("正位", text)
        self.assertNotIn("逆位", text)
        data["cards"][0]["orientation"] = "upright"
        with self.assertRaises(ValueError):
            parse_report(json.dumps(data), context)

    def test_only_plain_prose_can_fallback(self):
        self.assertTrue(is_plain_text("愚者逆位提醒你谨慎行动。"))
        for raw in ('{"overview":', '```json\n{}', '[{"cards":[]} ]', '{"bad": 2}'):
            self.assertFalse(is_plain_text(raw))
            with self.assertRaises(ValueError):
                parse_report(raw, CONTEXT)


class ChoiceReportTest(unittest.TestCase):
    def test_five_cards_and_choices(self):
        context=dict(CONTEXT,layout='choice',choices=['A方案','B方案'],cards=[dict(id=str(i), name='牌'+str(i), position=pos,isReversed=False) for i,pos in enumerate(['当前处境','A 的发展','A 的走向','B 的发展','B 的走向'])])
        data=response(); data['cards']=[dict(cardId=c['id'],orientation='upright',interpretation='牌意') for c in context['cards']]
        result=parse_report(json.dumps(data),context)
        self.assertEqual(result['choices'],['A方案','B方案']);self.assertEqual(result['layout'],'choice');self.assertEqual(len(result['cards']),5)
        data['cards'].pop()
        with self.assertRaises(ValueError): parse_report(json.dumps(data),context)
