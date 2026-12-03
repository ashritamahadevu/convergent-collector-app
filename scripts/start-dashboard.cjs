// The scenario route exists only for this local test command.
// Running dist/dashboard-backend.cjs directly, and the installed app, leave it off.
process.env.DRAWBRIDGE_DEMO_SCENARIOS = "1";
require("../dist/dashboard-backend.cjs");
