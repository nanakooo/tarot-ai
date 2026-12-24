import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CHOICE_CELLS, choiceLabel } from './choiceLayout.js'

test('二选一：中间现状、左 A、右 B，发展在走向上方且抽牌次序不变', () => {
  assert.deepEqual(CHOICE_CELLS.map(({ column, row }) => [column, row]), [[1, 0], [0, 1], [0, 2], [2, 1], [2, 2]])
  assert.equal(choiceLabel(['留在现公司', '接受新机会'], 1), '选项 B：接受新机会')
  assert.equal(choiceLabel([], 0), '选项 A')
})
