import { choiceLabel } from '../choiceLayout'

export default function ChoiceBranches({ choices }) {
  return <>
    <div className="choice-branch choice-branch-a" title={choiceLabel(choices, 0)}>{choiceLabel(choices, 0)}</div>
    <div className="choice-branch choice-branch-b" title={choiceLabel(choices, 1)}>{choiceLabel(choices, 1)}</div>
  </>
}
