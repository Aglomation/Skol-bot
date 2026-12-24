import type { VoiceState } from "discord.js";
import { Events } from "discord.js";
import { CheckListeners } from "../features/radio/player.js";
import { LogVoice } from "../features/serverLog.js";
import { UpdateTempChannels } from "../features/tempVoice.js";
import { SafeError } from "../utils/errorText.js";

export default {
	name: Events.VoiceStateUpdate,
	once: false,
	async execute(before: VoiceState, after: VoiceState) {
		if (before.channelId === after.channelId) return;

		// not awaited, a temporary channel shouldn't wait for the log
		LogVoice(before, after).catch((error) => console.error("Could not log a voice change:", SafeError(error)));
		CheckListeners(after.guild);
		await UpdateTempChannels(before, after);
	},
};
