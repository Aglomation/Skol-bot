import { ButtonStyle, MessageFlags } from "discord.js";
import type { Poll, VoteResult } from "../../features/poll.js";
import { BuildPollMessage, GetPoll, HasVoted, POLL_BUTTON_ID, Vote } from "../../features/poll.js";
import { AskToConfirm } from "../../utils/confirm.js";
import { Info, Ok, Warn } from "../../utils/embeds.js";
import { SafeError } from "../../utils/errorText.js";
import { Respond } from "../../utils/respond.js";

const CLOSED = Info("This poll is closed.");
const ALREADY_VOTED = Warn("You've already voted. Anonymous votes are final.");

const IsOpen = (poll: Poll | null | undefined): poll is Poll => !!poll && Date.now() < poll.endsAt;

function VoteMessage(result: VoteResult, note: string) {
	if (result.state !== "voted") return Info("Vote removed.");
	const picked = result.picked.map((option) => `**${option}**`).join(", ");
	return Ok(`Voted for ${picked}\n-# ${note}`);
}

async function VotePublicly(interaction: GuildButtonInteraction, poll: Poll, index: number): Promise<void> {
	const result = await Vote(poll, interaction.user.id, index);
	if (result.state === "full") {
		await Respond(interaction, Warn(`You can pick up to ${result.max}. Unpick one first.`));
		return;
	}

	await interaction.update(await BuildPollMessage(interaction.client, poll));
	await interaction.followUp({ ...VoteMessage(result, "Press it again to undo."), flags: MessageFlags.Ephemeral });
}

async function VoteAnonymously(interaction: GuildButtonInteraction, poll: Poll, index: number): Promise<void> {
	if (HasVoted(poll, interaction.user.id)) {
		await Respond(interaction, ALREADY_VOTED);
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

	// it can have ended while they thought about it
	const current = await GetPoll(interaction.message.id);
	if (!IsOpen(current)) {
		await confirmation.update(CLOSED);
		return;
	}

	const result = await Vote(current, interaction.user.id, index);
	await confirmation.update(result.state === "already" ? ALREADY_VOTED : VoteMessage(result, "Nobody can see what you picked."));
	await interaction.message.edit(await BuildPollMessage(interaction.client, current)).catch((error) => console.error("Could not update a poll message:", SafeError(error)));
}

const button: Button = {
	data: { customId: POLL_BUTTON_ID },

	async execute(interaction: GuildButtonInteraction) {
		const poll = await GetPoll(interaction.message.id);
		const index = Number(interaction.customId.split(":")[1]);
		if (!IsOpen(poll) || !poll.options[index]) await Respond(interaction, CLOSED);
		else if (poll.anonymous) await VoteAnonymously(interaction, poll, index);
		else await VotePublicly(interaction, poll, index);
	},
};

export default button;
