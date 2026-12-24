import { InteractionContextType, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import { CanSeeVoters, GetPollChoices } from "../../../features/poll.js";
import { Suggest } from "../../../utils/choices.js";
import { CanView } from "../../../utils/permissions.js";
import { RunSubcommand } from "../../../utils/subcommands.js";
import { builder as createBuilder } from "./create.js";
import { builder as endBuilder } from "./end.js";
import { builder as votersBuilder } from "./voters.js";

const command: Command = {
	data: new SlashCommandBuilder()
		.setName("poll")
		.setDescription("Polls with up to 25 options, anonymous if you want")
		.setContexts(InteractionContextType.Guild)
		.addSubcommand(createBuilder)
		.addSubcommand(endBuilder)
		.addSubcommand(votersBuilder),

	autocomplete: Suggest({
		poll: (typed, { guildId, member, options }) => {
			const forVoters = options.getSubcommand() === "voters";
			const isAdmin = member.permissions.has(PermissionFlagsBits.Administrator);
			return GetPollChoices(guildId, typed, (poll) => CanView(member, poll.channelId) && (!forVoters || CanSeeVoters(poll, isAdmin)));
		},
	}),

	execute: (interaction) => RunSubcommand(import.meta.url, interaction),
};

export default command;
