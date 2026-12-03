# Recording cues

Keep this on another screen. Recordly is recording the whole display.

Zoom by resting the pointer on the thing you are about to talk about, then press Ctrl+Alt+Z. The side columns want the tightest zoom. The code and the dashboard want a looser one.

## Before you hit record

1. From the repo, run `npm run demo:extension`.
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

Point at the question text in the right column. Tight zoom.

Say: "I have to answer this before that code stays."

## 4. Show explanation

Hover the goblin above the question until **Show explanation** appears. Tight zoom. Leave it unclicked.

Say: "I can ask for the explanation."

## 5. A wrong answer

Pick an answer that does not match those four functions. If the right one is selected, the check closes immediately and the next beat disappears. Point at the wrong choice, mark a zoom, and click it. Then point at **Submit!** and click it.

Say: "I'll take a guess."

## 6. After the miss

The goblin marks it wrong. Point at **Drop the bridge** (the up arrow), then at the down arrow under the goblin. That down arrow is Try again. Tight zoom on each. Click only **Drop the bridge**.

Say: "I can drop the bridge and keep the code, or try again."

The code stays. This check is one moment. The next window is a different project.

## 7. The dashboard

Close the editor. The dashboard that follows in `npm run demo` clicks itself, so for this take open the dashboard and click it yourself. The sample project is named **Strong**. It is several weeks of saved checks, not the order-totals question you just did.

Say: "This is Strong, a project that already has a few weeks of checks."

The left rail, top to bottom, is Home, History, Growth, Map.

**Home.** Stay wide. Point across the summary.

**History.** Click History. Stay wide on the list, then click the newest check, "What does average() do?". Zoom that opened row, about one and a half times, enough to read the answer, the feedback, the file, and the score.

Say: "Each check is saved with the question, the answer, and the score."

**Growth.** Click Growth. Zoom the weekly chart, not the whole window.

Say: "The score has been climbing."

**Map.** Click Map. Zoom one file and its card.

Say: "And I can see which files I actually understand."

**Home.** Click Home. Stay wide. Stop Recordly.
