import { CelebrateBirthdays } from "../../features/birthdays.js";
import { ForEachGuild } from "../../utils/guilds.js";

// immediate for a midnight it missed while it was off, nobody is celebrated twice
const repeating: Repeating = {
	data: { clockTime: "00:00", immediate: true },
	execute: (client) => ForEachGuild(client, CelebrateBirthdays),
};

export default repeating;
