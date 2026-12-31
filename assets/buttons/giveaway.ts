import { MessageFlags } from "discord.js";
import { BuildGiveawayMessage, FindGiveaway, GIVEAWAY_BUTTON_ID, ToggleGiveawayEntry } from "../../features/giveaway.js";
import { Fail, Info, Ok } from "../../utils/embeds.js";
import { Respond } from "../../utils/respond.js";

const button: Button = {
	data: { customId: GIVEAWAY_BUTTON_ID },

	async execute(interaction: GuildButtonInteraction) {
		const giveaway = await FindGiveaway(interaction.guildId, interaction.message.id);
		if (!giveaway) {
			await Respond(interaction, Fail("This giveaway isn't running anymore."));
			return;
		}

		const result = await ToggleGiveawayEntry(giveaway, interaction.member);
		if (result.state === "blocked") {
			await Respond(interaction, Fail(result.reason));
			return;
		}

		await interaction.update(await BuildGiveawayMessage(interaction.client, giveaway));
		const answer = result.state === "entered" ? Ok("You're in.\n-# Press it again to leave.") : Info("You left the giveaway.");
		await interaction.followUp({ ...answer, flags: MessageFlags.Ephemeral });
	},
};

export default button;
