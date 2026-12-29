import type { BaseMessageOptions, RepliableInteraction } from "discord.js";
import { MessageFlags } from "discord.js";

type Answer = BaseMessageOptions & { flags?: MessageFlags.IsComponentsV2 };

const Hidden = ({ flags }: Answer) => (flags ? ([MessageFlags.Ephemeral, flags] as const) : MessageFlags.Ephemeral);

/** After deferUpdate this changes the message the button is on */
export async function Respond(interaction: RepliableInteraction, answer: Answer): Promise<void> {
	if (interaction.deferred || interaction.replied) await interaction.editReply(answer);
	else await interaction.reply({ ...answer, flags: Hidden(answer) });
}

export async function RespondWithMany(interaction: RepliableInteraction, [first, ...rest]: Answer[]): Promise<void> {
	await Respond(interaction, first);
	for (const answer of rest) await interaction.followUp({ ...answer, flags: Hidden(answer) });
}
