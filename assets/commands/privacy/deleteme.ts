import type { SlashCommandSubcommandBuilder } from "discord.js";
import { DeleteMemberData } from "../../../features/privacy.js";
import { RemoveVerifiedRoles } from "../../../features/verify/roles.js";
import { AskToConfirm } from "../../../utils/confirm.js";
import { Fail, Info, Ok } from "../../../utils/embeds.js";
import { SafeError } from "../../../utils/errorText.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("deleteme")
		.setDescription("Request deletion of your data. This action is irreversible");

async function DeleteEverything({ client, guild, member }: GuildCommandInteraction) {
	if (!(await RemoveVerifiedRoles(member))) {
		return Fail("I couldn't remove your verified role, so nothing was deleted. Open a ticket and the staff will help.");
	}

	try {
		const keptHistory = await DeleteMemberData(client, guild.id, member.id);
		return Ok(
			"Your data is deleted and your access to the server is removed." +
				(keptHistory ? "\n-# Your moderation history is kept, as the privacy policy says." : "") +
				"\n-# Tickets and the staff's log channels aren't cleared automatically, open a ticket if you want that.",
			"Data deleted",
		);
	} catch (error) {
		console.error("Could not delete someone's data:", SafeError(error));
		return Fail("Couldn't delete your data, try again in a moment or open a ticket.");
	}
}

export default async function command(interaction: GuildCommandInteraction) {
	const confirmation = await AskToConfirm(interaction, {
		question: "Delete all your data?\n-# This can't be undone and removes your access to the server.",
		confirmLabel: "Delete my data",
		confirmEmoji: "🗑️",
		nothingDone: "Nothing was deleted.",
	});
	if (!confirmation) return;

	await confirmation.update(Info("Deleting your data..."));
	await interaction.editReply(await DeleteEverything(interaction));
}
