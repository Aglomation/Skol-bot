import type { MessageReaction } from "discord.js";

export async function FetchReactionUsers(reaction: MessageReaction): Promise<{ id: string; bot: boolean }[]> {
	const all: { id: string; bot: boolean }[] = [];
	let after: string | undefined;
	for (;;) {
		const page = await reaction.users.fetch({ limit: 100, after });
		all.push(...page.map((user) => ({ id: user.id, bot: user.bot })));
		if (page.size < 100) return all;
		after = page.lastKey();
	}
}
