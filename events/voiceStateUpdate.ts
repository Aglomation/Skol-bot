import type { VoiceChannel, VoiceState } from "discord.js";
import { ChannelType, EmbedBuilder, Events, PermissionFlagsBits } from "discord.js";
import { GetServerConfig } from "../utils/configManager.js";
import { COLORS } from "../utils/embeds.js";
import { CanCreateTempChannel, DefaultName, ForgetTempChannel, HandOverTempChannel, IsTempChannel, SetTempOwner } from "../utils/tempVoice.js";

const TEMP_VC_BITRATE = 96000;

export default {
    name: Events.VoiceStateUpdate,
    once: false,
    async execute(oldState: VoiceState, newState: VoiceState) {
        // muting, deafening and streaming also end up here, only joining, leaving and moving matters
        if (oldState.channelId === newState.channelId) return;

        const guild = newState.guild;
        const tempChannelId = await GetServerConfig(guild.id, "tempVcMainChannel");
        const tempCategoryId = await GetServerConfig(guild.id, "tempvcCategory");

        // temporary voice channels aren't set up in this server
        if (!tempChannelId || !tempCategoryId) return;

        // Deletes the temporary channel they left when nobody is in it anymore
        // channels that an admin put in the category by hand are not temporary, those stay
        const oldChannel = oldState.channel;
        if (oldChannel && IsTempChannel(oldChannel, tempChannelId, tempCategoryId)) {
            if (oldChannel.members.size === 0) {
                ForgetTempChannel(oldChannel.id);
                await oldChannel.delete().catch(() => null);
            } else if (oldState.member) {
                await HandOverTempChannel(oldChannel, oldState.member);
            }
        }

        // Joining the main channel makes a new temporary channel, this also works when they come from another temporary one
        const member = newState.member;
        if (newState.channelId !== tempChannelId || !member) return;

        // joining and leaving over and over would make a pile of channels
        if (!CanCreateTempChannel(member.id)) {
            await newState.disconnect("Too many temporary channels at once").catch(() => null);
            return;
        }

        const verifiedRoleId = await GetServerConfig(guild.id, "verifiedRoleId");

        let channel: VoiceChannel | null = null;
        try {
            channel = await guild.channels.create({
                name: DefaultName(member),
                type: ChannelType.GuildVoice,
                parent: tempCategoryId,
                bitrate: TEMP_VC_BITRATE,
                permissionOverwrites: [
                    {
                        id: member.id,
                        allow: [
                            PermissionFlagsBits.ViewChannel,
                            PermissionFlagsBits.Connect,
                            PermissionFlagsBits.Speak,
                            PermissionFlagsBits.MoveMembers,
                        ],
                    },
                    {
                        id: (verifiedRoleId && guild.roles.cache.get(verifiedRoleId)?.id) || guild.roles.everyone.id,
                        allow: [PermissionFlagsBits.ViewChannel],
                    },
                ],
            });
            SetTempOwner(channel.id, member.id);

            await newState.setChannel(channel);
            await channel.send({
                content: `<@${member.id}>`,
                embeds: [
                    new EmbedBuilder()
                        .setColor(COLORS.info)
                        .setTitle("🔊 Your voice channel")
                        .setDescription(
                            "`/tempvc name` · `/tempvc limit` · `/tempvc visibility` · `/tempvc invite`\n" +
                            "-# Whitelist is off by default.",
                        ),
                ],
                allowedMentions: { users: [member.id] },
            }).catch(() => null);
        } catch (error) {
            console.error("Could not create a temporary voice channel:", error);

            // nobody ever got in (they left before the move), so nothing would delete it later
            if (channel) {
                ForgetTempChannel(channel.id);
                await channel.delete().catch(() => null);
            }
        }
    },
};
