import { Deadlines } from "../../features/deadlines.js";

const button: Button = {
	data: { customId: "deadlines" },
	execute: Deadlines.PressButton,
};

export default button;
