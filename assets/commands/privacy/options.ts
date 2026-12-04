import type{
    ChatInputCommandInteraction,
    SlashCommandSubcommandBuilder,
} from "discord.js";

import { MessageFlags } from "discord.js";

import { Fail, Ok } from "../../../utils/embeds.js";
import { PRIVACY_PREFERENCE } from "../../../utils/privacyOptions.js";
import { PROFILE_FAILED, UpdateProfile } from "../../../utils/profileManager.js";

const PRIVACY_CHOICES = [
    { name: "Keep everything", value: PRIVACY_PREFERENCE.KEEP_ALL },
    { name: "Delete all optionally added data, birthday etc (Default)", value: PRIVACY_PREFERENCE.DELETE_OPTIONAL },
    // the moderation history stays, so a ban still counts if you come back
    { name: "Delete everything except the moderation history, you have to verify again if you rejoin", value: PRIVACY_PREFERENCE.DELETE_ALL },
];

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
        .setName("options")
        .setDescription("How your data is handled after you leave the server")
        .addIntegerOption((option) =>
            option
                .setName("option")
                .setDescription("What to do with your data after you leave the server")
                .setRequired(true)
                .setChoices(...PRIVACY_CHOICES)
        );

export default async function command(
	interaction: ChatInputCommandInteraction,
) {
    if (!interaction.guild) {
        await interaction.reply({
            ...Fail("This only works in a server."),
            flags: MessageFlags.Ephemeral,
        });
        return;
    }
    
    const optionValue = interaction.options.getInteger("option", true);
    const selectedChoiceName = PRIVACY_CHOICES.find(c => c.value === optionValue)?.name;

    const saved = await UpdateProfile(interaction.user.id, interaction.guild.id, { privacyOption: optionValue });
    if (saved === PROFILE_FAILED) {
        await interaction.reply({
            ...Fail("Couldn't save your preference, try again later."),
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    await interaction.reply({
        ...Ok(`🔐 Privacy set to **${selectedChoiceName}**`),
        flags: MessageFlags.Ephemeral,
    });
};