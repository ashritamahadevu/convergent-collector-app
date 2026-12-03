// Central, editable configuration for the demo automations.
//
// Everything that controls how the recording looks lives here. Change the
// numbers under `pace` to speed up or slow down the whole run, then re-run:
//   npm run demo:dashboard
//   npm run demo:extension
//
// All timings are in milliseconds.
module.exports = {
  pace: {
    beatMs: 1540, // pause on a meaningful moment, so a viewer can read it
    stepMs: 880, // pause between ordinary UI steps
    clickMs: 495, // settle time right after a click
    typeMs: 55, // delay per typed character (human-like typing; kept at full speed)
    startupMs: 2750, // grace period after a window first appears
    sectionMs: 8000, // hold on a quiz section so the cursor can move there while you talk
  },

  dashboard: {
    // One of: fresh | steady | decay | strong | struggling
    scenario: "strong",
    // The order the tour visits screens. Allowed: home, projects, history, growth, map
    tour: ["home", "history", "growth", "map"],
    screenshots: true, // save a PNG at each stop under demo/out/
  },

  extension: {
    // "" = auto-detect an installed VS Code. Set an absolute path to Code.exe to force one.
    editor: "",

    fileName: "order-totals.ts",
    fileSeed:
      "export type OrderLine = { quantity: number; price: number };\n\n" +
      "// The agent will add orderTotal below.\n\n",

    // Sent to the Claude Code sidebar. That sidebar is moved to the left.
    // Comprehension Guard opens the check on the right when Claude writes the function.
    prompt:
      "In order-totals.ts, replace the comment with one complete TypeScript block, applied in a single edit, not line by line. " +
      "Include lineSubtotal(line), which returns quantity times price; " +
      "merchandiseTotal(lines), which sums lineSubtotal for every line; " +
      "taxDue(merchandise, taxRate), which returns merchandise times taxRate; " +
      "and orderTotal(lines, taxRate), which adds merchandiseTotal and taxDue and rounds to the nearest cent. " +
      "Give each function a short doc comment and a worked numeric example in a comment. " +
      "The whole block should be well over 200 characters.",

    // Text that should appear once the generated code lands.
    expectInFile: "orderTotal",

    // "miss" = show Explain, pick a wrong multiple-choice answer, then show Bypass and Try again.
    // "bypass" = press Bypass instead.
    outcome: "miss",
    answer:
      "lineSubtotal multiplies one line's quantity by its price. merchandiseTotal " +
      "adds those line subtotals. taxDue multiplies that merchandise total by the " +
      "tax rate. orderTotal adds the merchandise total and the tax, then rounds " +
      "to the nearest cent.",
  },
};
