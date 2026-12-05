# Recording cues

Keep this on another screen. Recordly is recording the whole display.

Zoom by resting the pointer on the thing you are about to talk about, then press Ctrl+Alt+Z. The side columns want the tightest zoom. The code and the dashboard want a looser one.

## Before you hit record

1. From the repo, run `npm run demo`.
2. When Claude asks, click **Trust folder** yourself.
3. Start Recordly on the whole display.
4. Leave `npm run demo:go` alone. That command types the prompt and clicks the quiz for you.

## 1. Ask Claude

Point at the Claude box on the left. Mark a zoom.

Say: "First I ask Claude to write the order total."

Paste this into Claude, point at **Send message**, mark a zoom, then click it.

```
In order-totals.ts, replace the comment with one complete TypeScript block, applied in a single edit, not line by line. Include lineSubtotal(line), which returns quantity times price; merchandiseTotal(lines), which sums lineSubtotal for every line; taxDue(merchandise, taxRate), which returns merchandise times taxRate; and orderTotal(lines, taxRate), which adds merchandiseTotal and taxDue and rounds to the nearest cent. Give each function a short doc comment and a worked numeric example in a comment. The whole block should be well over 200 characters.
```

## 2. The code lands

Stay wide on the editor. Wait until the functions appear and the check opens on the right.

Say: "Claude writes it into the file, and the check opens beside it."

## 3. The question

Wait until the right column shows a generated multiple-choice question: several choices and **Submit!**, not a typing box. The red bridge sits above the goblin on this screen, before any answer.

Point at the question text. Tight zoom.

Say: "I have to answer this before that code stays."

## 4. Drop the bridge

Point at the red bridge. Hovering lowers the two leaves from upright to flat, and they rise again when you move away. It only drops when you actually click, so you can rest on it while you talk. Do not click yet.

Say: "I can drop the bridge and keep the code without answering."

## 5. Show explanation

Hover the goblin until **Show explanation** appears. Tight zoom. Leave it unclicked.

Say: "Or I can ask for the explanation."

## 6. A wrong answer

Pick a choice that does not match the functions. If the right one is selected, the check closes immediately. Point at the wrong choice, mark a zoom, and click it. Then point at **Submit!** and click it.

Say: "I'll take a guess."

## 7. After the miss

The goblin marks it wrong. Point at the red down arrow. That is Try again. The bridge is not on this screen.

Say: "I can try again."

Click the down arrow to return to the question, then click the red bridge so the code stays. Clicking commits the drop; hovering alone does not. Stop Recordly.
