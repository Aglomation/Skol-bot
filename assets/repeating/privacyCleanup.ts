import { CleanUpLeftMembers } from "../../features/privacy.js";
import { ForEachGuild } from "../../utils/guilds.js";

const repeating: Repeating = {
	data: { clockTime: "04:00" },
	execute: (client) => ForEachGuild(client, CleanUpLeftMembers),
};

export default repeating;
