import type {
    ChatInputCommandInteraction,
    SlashCommandSubcommandBuilder,
} from "discord.js";

import { AttachmentBuilder, EmbedBuilder, MessageFlags } from "discord.js";
import { COLORS, Info, Warn } from "../../../utils/embeds.js";
import { GetProfile } from "../../../utils/profileManager.js";

// discord only allows 2000 characters in a message, the moderation history can be longer than that
const MAX_INLINE_JSON = 1800;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
        .setName("mydata")
        .setDescription("View your saved data")


export default async function command(
	interaction: ChatInputCommandInteraction,
) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const userId = interaction.user.id;
    const guildId = interaction.guild?.id as string;
    const profile = await GetProfile(userId, guildId);

    if (!profile) {
        await interaction.editReply(Warn("No data saved about you."));
        return;
    }

    // staff notes are not shown to the user.
    const data = {
        ...profile,
        moderation: profile.moderation.map((action) =>
            action.type === "note"
                ? { type: action.type, at: action.at, reason: "<hidden>", by: "<hidden>" }
                : action,
        ),
    };
    const json = JSON.stringify(data, null, 2);

    if (json.length > MAX_INLINE_JSON) {
        await interaction.editReply({
            ...Info("Too long for a message, here's the file.", "Your data"),
            files: [new AttachmentBuilder(Buffer.from(json), { name: "mydata.json" })],
        });
        return;
    }

    const embed = new EmbedBuilder()
        .setTitle("📄 Your data")
        .setColor(COLORS.info)
        .setThumbnail(interaction.user.displayAvatarURL())
        .setDescription(`\`\`\`json\n${json}\n\`\`\``);

    await interaction.editReply({ embeds: [embed] });
}
