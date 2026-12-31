import { Reminders } from "../../features/reminders.js";

const button: Button = {
	data: { customId: "reminders" },
	execute: Reminders.PressButton,
};

export default button;
