import type { BaseMessageOptions, RepliableInteraction } from "discord.js";
import { MessageFlags } from "discord.js";

/** After deferUpdate this changes the message the button is on */
export async function Respond(interaction: RepliableInteraction, answer: BaseMessageOptions): Promise<void> {
	if (interaction.deferred || interaction.replied) await interaction.editReply(answer);
	else await interaction.reply({ ...answer, flags: MessageFlags.Ephemeral });
}

export async function RespondWithMany(interaction: RepliableInteraction, [first, ...rest]: BaseMessageOptions[]): Promise<void> {
	await Respond(interaction, first);
	for (const answer of rest) await interaction.followUp({ ...answer, flags: MessageFlags.Ephemeral });
}
