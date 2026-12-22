import type { ButtonInteraction } from "discord.js";
import { ButtonStyle, MessageFlags } from "discord.js";
import { BuildPollMessage, GetPoll, HasVoted, POLL_BUTTON_ID, type Poll, Vote, type VoteResult } from "../../features/poll.js";
import { AskToConfirm } from "../../utils/confirm.js";
import { Info, Ok, Warn } from "../../utils/embeds.js";
import { SafeError } from "../../utils/errorText.js";

const CLOSED = Info("This poll is closed.");
const ALREADY_VOTED = Warn("You've already voted. Anonymous votes are final.");

const button: Button = {
	data: {
		customId: POLL_BUTTON_ID,
	},
	async execute(interaction: ButtonInteraction) {
		const poll = await GetPoll(interaction.message.id);
		const index = Number(interaction.customId.split(":")[1]);
		if (!poll?.options[index]) {
			await interaction.reply({ ...CLOSED, flags: MessageFlags.Ephemeral });
			return;
		}

		if (poll.anonymous) await VoteAnonymously(interaction, poll, index);
		else await VotePublicly(interaction, poll, index);
	},
};

async function VotePublicly(interaction: ButtonInteraction, poll: Poll, index: number) {
	const result = await Vote(poll, interaction.user.id, index);
	if (result.state === "full") {
		await interaction.reply({ ...Warn(`You can pick up to ${result.max}. Unpick one first.`), flags: MessageFlags.Ephemeral });
		return;
	}

	await interaction.update(await BuildPollMessage(interaction.client, poll));
	await interaction.followUp({ ...VoteMessage(result, "Press it again to undo."), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
}

// the press is answered with the question, so the poll message is edited directly after
async function VoteAnonymously(interaction: ButtonInteraction, poll: Poll, index: number) {
	if (HasVoted(poll, interaction.user.id)) {
		await interaction.reply({ ...ALREADY_VOTED, flags: MessageFlags.Ephemeral });
		return;
	}

	const confirmation = await AskToConfirm(interaction, {
		question: `Vote for **${poll.options[index]}**?\n-# Anonymous votes are final, you can't change it later.`,
		confirmLabel: "Vote",
		confirmEmoji: "🗳️",
		confirmStyle: ButtonStyle.Primary,
		nothingDone: "No vote was cast.",
	});
	if (!confirmation) return;

	const stillRunning = await GetPoll(interaction.message.id);
	if (!stillRunning) {
		await confirmation.update({ ...CLOSED, components: [] });
		return;
	}

	const result = await Vote(stillRunning, interaction.user.id, index);
	await confirmation.update({ ...(result.state === "already" ? ALREADY_VOTED : VoteMessage(result, "Nobody can see what you picked.")), components: [], allowedMentions: { parse: [] } });
	await interaction.message.edit(await BuildPollMessage(interaction.client, stillRunning)).catch((error) => console.error("Could not update a poll message:", SafeError(error)));
}

function VoteMessage(result: VoteResult, note: string) {
	if (result.state !== "voted") return Info("Vote removed.");
	const picked = result.picked.map((option) => `**${option}**`).join(", ");
	return Ok(`Voted for ${picked}\n-# ${note}`);
}

export default button;
