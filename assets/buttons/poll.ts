import type { ButtonInteraction } from "discord.js";
import { MessageFlags } from "discord.js";
import { BuildPollMessage, GetPoll, POLL_BUTTON_ID, Vote } from "../../features/poll.js";
import { Fail, Info, Ok, Warn } from "../../utils/embeds.js";
import { AskToConfirm } from "../../utils/confirm.js";

// an option of a poll: poll:<option number>, the poll is found from the message the button is on
const button: Button = {
	data: {
		customId: POLL_BUTTON_ID,
	},
	async execute(interaction: ButtonInteraction) {
		const poll = await GetPoll(interaction.message.id);
		const index = Number(interaction.customId.split(":")[1]);
		if (!poll || !Number.isInteger(index) || !poll.options[index]) {
			await interaction.reply({ ...Fail("This poll has ended."), flags: MessageFlags.Ephemeral });
			return;
		}
		if (poll.anonymous) {
			const confirmation = await AskToConfirm(interaction, {
				question: "This poll is anonymous, due to how its votes are stored you can't change your vote later. Are you sure?",
				confirmLabel: "Yes",
			});
			if (!confirmation) return;
		}
		const result = await Vote(poll, interaction.user.id, index);
		if (result.state === "already") {
			await interaction.reply({ ...Warn("You already voted. Anonymous votes can't be changed, nobody knows what yours was, even the bot doesn't know."), flags: MessageFlags.Ephemeral });
			return;
		}
		if (result.state === "full") {
			await interaction.reply({ ...Warn(`You can pick ${result.max} at most. Press one of yours to take it back first.`), flags: MessageFlags.Ephemeral });
			return;
		}
		
		// the new numbers for everyone, and the one who pressed is told what they have picked now
		await interaction.update(BuildPollMessage(poll));
		const picked = result.state === "voted" ? result.picked.map((option) => `**${option}**`).join(", ") : "";
		await interaction.followUp({
			...(result.state === "voted"
				? Ok(`🗳️ You voted for ${picked}. ${!poll.anonymous ? "Press it again to take it back.":""}`)
				: Info("Your vote was taken back.")),
			flags: MessageFlags.Ephemeral,
			allowedMentions: { parse: [] },
		});
	},
};

export default button;
