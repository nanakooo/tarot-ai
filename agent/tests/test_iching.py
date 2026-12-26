"""与外部模型无关的易经数据库与报告验收。"""
import json
import sqlite3
from pathlib import Path
import unittest
from agent.app.report import parse_report
ROOT=Path(__file__).resolve().parents[2]

class IChingTests(unittest.TestCase):
    def test_database(self):
        with sqlite3.connect(ROOT/'preview_app/data/tarot_kb.db') as conn:
            self.assertEqual(dict(conn.execute('SELECT deck, COUNT(*) FROM cards GROUP BY deck')),{'iching':64,'tarot':78,'lenormand':34})
            self.assertEqual(conn.execute("SELECT count(*) FROM card_topics WHERE deck='iching'").fetchone()[0],256)
            self.assertEqual(conn.execute("SELECT count(*) FROM card_combos WHERE deck='iching'").fetchone()[0],10)
            self.assertEqual(conn.execute("SELECT count(*) FROM cards WHERE deck='iching' AND reversed='' AND image LIKE 'cards/iching/%'").fetchone()[0],64)
            self.assertEqual(conn.execute('pragma integrity_check').fetchone()[0],'ok')
    def test_report(self):
        context={'deck':'iching','question':'如何准备','cards':[{'id':'yi-1','name':'乾为天','position':'此刻卦象','isReversed':False}]}
        data={'overview':'先准备','cards':[{'cardId':'yi-1','orientation':'none','interpretation':'依据卦象整理行动'}],'synthesis':'','actions':['列出目标'],'reflection':'还需要什么信息？'}
        self.assertEqual(parse_report(json.dumps(data),context)['deck'],'iching')
        data['cards'][0]['orientation']='reversed'
        with self.assertRaises(ValueError): parse_report(json.dumps(data),context)

if __name__ == '__main__': unittest.main()
