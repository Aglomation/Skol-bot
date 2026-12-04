import type { ChatInputCommandInteraction } from "discord.js";
import { MessageFlags, SlashCommandBuilder } from "discord.js";
import { Info } from "../../utils/embeds.js";

const command: Command = {
	data: new SlashCommandBuilder()
		.setName("ping")
		.setDescription("Checks the bot latency"),

	async execute(interaction: ChatInputCommandInteraction) {
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });

		const sent = await interaction.fetchReply();

		const roundtrip = sent.createdTimestamp - interaction.createdTimestamp;
		const websocket = interaction.client.ws.ping;

		await interaction.editReply(Info(`Roundtrip **${roundtrip}ms** · WebSocket **${websocket}ms**`, "🏓 Pong!"));
	},
};

export default command;
