import type { Client } from "discord.js";
import { InOrder } from "./async.js";

const LoadInOrder = InOrder();
let fetched = false;

/** One of the bot's own emojis, made the first time it is needed */
export const BotEmoji = ({ application: { emojis } }: Client<true>, name: string, draw: () => Buffer): Promise<string> =>
	LoadInOrder("emojis", async () => {
		if (!fetched) await emojis.fetch();
		fetched = true;

		const saved = emojis.cache.find((emoji) => emoji.name === name);
		return (saved ?? (await emojis.create({ attachment: draw(), name }))).toString();
	});
