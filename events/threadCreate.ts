import type { ThreadChannel } from "discord.js";
import { Events } from "discord.js";
import { FindBlockedWord } from "../features/automod.js";
import { SendSupportMessage } from "../features/support.js";
import { GetServerConfig } from "../utils/configManager.js";
import { SendLog } from "../utils/logChannel.js";

export default {
	name: Events.ThreadCreate,
	once: false,
	async execute(thread: ThreadChannel, newlyCreated: boolean) {
		if (!newlyCreated) return;

		const word = await FindBlockedWord(thread.guildId, thread.name);
		if (word) await SendLog(thread.client, thread.guildId, `Check the name of <#${thread.id}>, made by <@${thread.ownerId}>, matched \`${word}\`.`);

		if (thread.parentId === (await GetServerConfig(thread.guildId, "supportChannel"))) await SendSupportMessage(thread);
	},
};
