import { RecordSnapshot } from "../../features/memberHistory.js";
import { ForEachGuild } from "../../utils/guilds.js";

const repeating: Repeating = {
	data: { clockTime: "00:10", immediate: true },
	execute: (client) => ForEachGuild(client, RecordSnapshot),
};

export default repeating;
