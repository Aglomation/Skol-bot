import type { ButtonInteraction, GuildMember } from "discord.js";
import { MessageFlags } from "discord.js";
import { Fail } from "../../utils/embeds.js";
import { SendLog } from "../../utils/logChannel.js";
import { GetActiveBan } from "../../utils/moderationManager.js";
import { GetProfileStrict } from "../../utils/profileManager.js";
import { BuildStep } from "../../utils/verifyFlow.js";

const TRY_AGAIN_TEXT = "Något gick fel, försök igen om en stund.";

const button: Button = {
	data: {
		customId: "verify",
	},
	async execute(interaction: ButtonInteraction) {
		if (!interaction.guild) {
			// the button is only posted in servers, this keeps TypeScript sure the guild is there
			await interaction.reply({ ...Fail("Knappen fungerar bara i en server."), flags: MessageFlags.Ephemeral });
			return;
		}
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });

		// the ban check on join can fail, so it is checked again here
		// if the database doesn't answer nobody gets through, they can try again
		let profile: UserProfile | null;
		try {
			profile = await GetProfileStrict(interaction.user.id, interaction.guild.id);
		} catch (error) {
			console.error("Could not check the ban list in the verify button:", error);
			await interaction.editReply(Fail(TRY_AGAIN_TEXT));
			return;
		}

		if (GetActiveBan(profile)) {
			const member = interaction.member as GuildMember;
			if (!member) {
				await interaction.editReply(Fail(TRY_AGAIN_TEXT));
				return;
			}

			// the ban list check on join failed or was skipped, so it is done here
			const kicked = await member.kick("User is banned").then(() => true).catch(() => false);
			await SendLog(
				interaction.client,
				interaction.guild.id,
				kicked
					? `<@${member.id}> is on the ban list and pressed verify, they were kicked.`
					: `<@${member.id}> is on the ban list and pressed verify, but I couldn't kick them, please do it by hand.`,
			);
			if (!kicked) await interaction.editReply(Fail("Du är avstängd från servern."));
			return;
		}

		await interaction.editReply(BuildStep("city", [], "verify"));
	},
};

export default button;
