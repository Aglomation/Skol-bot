import type { VoiceChannel } from "discord.js";
import { LabelBuilder, MessageFlags, ModalBuilder, TextInputStyle } from "discord.js";
import { GetPanelChannel, LimitChannel, LockChannel, MAX_VOICE_USERS, RefreshVoicePanel, RenameTempChannel, ShowChannel, VOICE_PANEL_ID } from "../../features/tempVoice.js";
import { OkUnless } from "../../utils/embeds.js";
import { AskWithModal, TextInput } from "../../utils/modals.js";

type Change = { problem: Problem | null; done: string };

async function ChangeWithForm(interaction: GuildButtonInteraction, label: string, description: string, maxLength: number, change: (typed: string) => Promise<Change>): Promise<void> {
	const input = TextInput("value", TextInputStyle.Short, { maxLength, required: true });
	const form = new ModalBuilder().setTitle("Your voice channel").addLabelComponents(new LabelBuilder().setLabel(label).setDescription(description).setTextInputComponent(input));

	const submitted = await AskWithModal(interaction, form);
	if (!submitted) return;
	await submitted.deferReply({ flags: MessageFlags.Ephemeral });

	const { problem, done } = await change(submitted.fields.getTextInputValue("value").trim());
	await submitted.editReply(OkUnless(problem, done));
}

async function ChangeLimit(channel: VoiceChannel, typed: string): Promise<Change> {
	const users = Number(typed);
	if (!/^\d+$/.test(typed) || users > MAX_VOICE_USERS) return { problem: `Write a number from 0 to ${MAX_VOICE_USERS}.`, done: "" };
	return { problem: await LimitChannel(channel, users), done: `Limit set to **${users === 0 ? "unlimited" : users}**.` };
}

const SWITCHES: Record<string, { change: (channel: VoiceChannel) => Promise<Problem | null>; done: string; state: { locked?: boolean; visible?: boolean } }> = {
	lock: { change: (channel) => LockChannel(channel, true), done: "Locked, only operators and invited people can join.", state: { locked: true } },
	unlock: { change: (channel) => LockChannel(channel, false), done: "Unlocked, everyone who sees it can join.", state: { locked: false } },
	hide: { change: (channel) => ShowChannel(channel, false), done: "Hidden, only operators and invited people see it.", state: { visible: false } },
	show: { change: (channel) => ShowChannel(channel, true), done: "Everyone can see it.", state: { visible: true } },
};

const button: Button = {
	data: { customId: VOICE_PANEL_ID },

	async execute(interaction: GuildButtonInteraction) {
		const channel = await GetPanelChannel(interaction);
		if (!channel) return;

		const [, action] = interaction.customId.split(":");
		if (action === "name") {
			await ChangeWithForm(interaction, "New name", "Discord allows 2 renames every 10 minutes", 100, async (name) => ({ problem: await RenameTempChannel(channel, name), done: `Renamed to **${name}**.` }));
			return;
		}
		if (action === "limit") {
			await ChangeWithForm(interaction, "How many can be in it", "0 is unlimited", 2, (typed) => ChangeLimit(channel, typed));
			return;
		}

		await interaction.deferReply({ flags: MessageFlags.Ephemeral });
		const { change, done, state } = SWITCHES[action];
		const problem = await change(channel);
		await interaction.editReply(OkUnless(problem, done));
		if (!problem) await RefreshVoicePanel(interaction.message, channel, state);
	},
};

export default button;
