import { RunReminderTick } from "../../features/reminders.js";

const repeating: Repeating = {
	data: { time: 15 * 1000, immediate: true },
	execute: RunReminderTick,
};

export default repeating;
