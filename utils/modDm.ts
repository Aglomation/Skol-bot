import type { User } from "discord.js";
import { EmbedBuilder } from "discord.js";

// the footer of most dms to punished users, replies to the bot reach the staff
export const DM_FOOTER = "Think it's a mistake? Reply here and the staff will see it.";

/**
 * The dm a user gets about a moderation action, a small embed instead of a wall of text
 * @param fields Short lines like Reason or Ends, shown under the title
 */
export function ModDm(
	color: number,
	title: string,
	fields: { name: string; value: string; inline?: boolean }[],
	footer = DM_FOOTER,
): EmbedBuilder {
	return new EmbedBuilder()
		.setColor(color)
		.setTitle(title)
		.addFields(fields.map((field) => ({ ...field, value: field.value.slice(0, 1024) })))
		.setFooter({ text: footer });
}

/**
 * Sends a DM, false if it couldn't be delivered (closed DMs, blocked the bot...)
 */
export async function SendDirectMessage(user: User, embed: EmbedBuilder): Promise<boolean> {
	return await user.send({ embeds: [embed] }).then(
		() => true,
		() => false,
	);
}
