import type { MessageContextMenuCommandInteraction, SlashCommandStringOption } from "discord.js";
import { MessageFlags } from "discord.js";
import type { Giveaway } from "../../../features/giveaway.js";
import { CanManageGiveaway, FindGiveaway, IsActive } from "../../../features/giveaway.js";
import { Fail, Warn } from "../../../utils/embeds.js";

export type GiveawayInteraction = GuildCommandInteraction | MessageContextMenuCommandInteraction<"cached">;

export const GiveawayOption = (description: string) => (option: SlashCommandStringOption) =>
	option.setName("giveaway").setDescription(description).setAutocomplete(true).setRequired(true);

export async function StartGiveawayCommand(interaction: GiveawayInteraction, action: string, state: "running" | "ended" | "any"): Promise<Giveaway | null> {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const fromMenu = interaction.isMessageContextMenuCommand();
	const giveaway = await FindGiveaway(interaction.guild.id, fromMenu ? interaction.targetId : interaction.options.getString("giveaway", true));
	if (!giveaway) {
		const why = fromMenu ? "That message isn't a giveaway, or it ended more than 7 days ago." : "Giveaway not found, pick one from the list.\n-# Ended giveaways are kept for 7 days.";
		await interaction.editReply(Fail(why));
		return null;
	}
	if (!(await CanManageGiveaway(interaction.member, giveaway))) {
		await interaction.editReply(Fail(`Only the host or an admin can ${action} this giveaway.`));
		return null;
	}
	if (state === "running" && !IsActive(giveaway)) {
		await interaction.editReply(Warn("That giveaway has already ended.\n-# Use `/giveaway reroll` to draw a new winner."));
		return null;
	}
	if (state === "ended" && IsActive(giveaway)) {
		await interaction.editReply(Warn("That giveaway is still running.\n-# End it first with `/giveaway end`."));
		return null;
	}
	return giveaway;
}
