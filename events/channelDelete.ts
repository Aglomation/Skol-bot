import type { Channel } from "discord.js";
import { Events } from "discord.js";
import { ForgetLock } from "../features/channelLock.js";
import { RemoveSticky } from "../features/sticky.js";

export default {
    name: Events.ChannelDelete,
    async execute(channel: Channel) {
        await RemoveSticky(channel.client, channel.id);
        await ForgetLock(channel.id);
    },
};
