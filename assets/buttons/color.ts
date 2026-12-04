import type { ButtonInteraction, GuildMember } from "discord.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags } from "discord.js";
import type { ColorRoles } from "../../utils/colorRoles.js";
import {
	BuildColorDone,
	BuildColorPicker,
	COLOR_BUTTON_ID,
	GetColorRoles,
	GetCurrentColor,
	ParseChoice,
	SetColor,
} from "../../utils/colorRoles.js";
import { COLORS, Fail, Info, Notice } from "../../utils/embeds.js";
import { IsVerified } from "../../utils/permissions.js";

// discord limits
const MAX_EMBEDS_PER_MESSAGE = 10;
const MAX_BUTTONS_PER_ROW = 5;

const button: Button = {
	data: { customId: COLOR_BUTTON_ID },
	async execute(interaction: ButtonInteraction) {
		if (!interaction.guild) return;

		const [, action, key] = interaction.customId.split(":");
		if (action === "cancel") {
			await interaction.update({ ...Info("Inget ändrades."), components: [] });
			return;
		}

		if (action === "preview") {
			const colors = GetColorRoles(interaction.guild);
			if (!colors) {
				await interaction.reply({ ...Fail("Det finns inga färgroller på servern längre."), components: [], flags: MessageFlags.Ephemeral });
				return;
			}
			await interaction.reply({ ...Info("Färgen syns i stapeln till vänster om varje embed."), components: [], flags: MessageFlags.Ephemeral });
			await SendColorPreview(interaction, colors);
			return;
		}

		const member = interaction.member as GuildMember;
		if (action !== "apply" || !(await IsVerified(member))) {
			await interaction.update({ ...Fail("Du måste vara verifierad för att välja en färg."), components: [] });
			return;
		}

		const colors = GetColorRoles(interaction.guild);
		if (!colors) {
			await interaction.update({ ...Fail("Det finns inga färgroller på servern längre."), components: [] });
			return;
		}

		const choice = ParseChoice(key ?? "", colors);
		if (!choice) {
			await interaction.update(PickerWithError(colors, member, "Den färgen finns inte längre, välj en annan."));
			return;
		}

		const color = choice === "none" ? null : choice;
		const result = await SetColor(member, colors, color);

		if (result === "ok") {
			await interaction.update({ content: "", ...BuildColorDone(color) });
			return;
		}

		const errors = {
			gone: "Den färgen finns inte längre, välj en annan.",
			"missing-permission": "Jag kan inte ge dig den rollen, be en administratör flytta upp min roll.",
			failed: "Något gick fel, försök igen.",
		};
		await interaction.update(PickerWithError(colors, member, errors[result]));
	},
};

// shows the picker again with the problem above it, the color select menu uses it too
export function PickerWithError(colors: ColorRoles, member: GuildMember, text: string) {
	const picker = BuildColorPicker(colors, GetCurrentColor(member, colors));
	return { ...picker, content: "", embeds: [Notice("error", text), ...picker.embeds] };
}

// one embed per color so its stripe shows the color, with an apply button for each under it
async function SendColorPreview(interaction: ButtonInteraction, colors: ColorRoles) {
	for (let i = 0; i < colors.options.length; i += MAX_EMBEDS_PER_MESSAGE) {
		const chunk = colors.options.slice(i, i + MAX_EMBEDS_PER_MESSAGE);

		const embeds = chunk.map((color) =>
			new EmbedBuilder()
				// same white swap as the color picker in utils/colorRoles.ts
				.setColor(color.hex === 0xFFFFFF ? 0xFFFFFE : color.hex)
				.setDescription(`⬅️ — ${color.label} \`#${color.hex.toString(16).padStart(6, "0").toUpperCase()}\``),
		);

		const buttons = chunk.map((color) =>
			new ButtonBuilder()
				.setCustomId(`${COLOR_BUTTON_ID}:apply:${color.roleId}`)
				.setLabel(color.label)
				.setStyle(ButtonStyle.Secondary)
				.setEmoji("🎨"),
		);

		const components = [];
		for (let j = 0; j < buttons.length; j += MAX_BUTTONS_PER_ROW) {
			components.push(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons.slice(j, j + MAX_BUTTONS_PER_ROW)));
		}

		await interaction.followUp({ embeds, components, flags: MessageFlags.Ephemeral });
	}

	const removeEmbed = new EmbedBuilder()
		.setColor(COLORS.error)
		.setDescription(`❌ — Ta bort färg`);
	const removeButton = new ButtonBuilder()
		.setCustomId(`${COLOR_BUTTON_ID}:apply:none`)
		.setLabel("Ta bort färg")
		.setStyle(ButtonStyle.Danger)
		.setEmoji("🗑️");
	const removeRow = new ActionRowBuilder<ButtonBuilder>().addComponents(removeButton);

	await interaction.followUp({ embeds: [removeEmbed], components: [removeRow], flags: MessageFlags.Ephemeral });
}

export default button;
