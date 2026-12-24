import { InteractionContextType, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";

import { GetBreakChoices } from "../../../features/breaks.js";
import { Suggest } from "../../../utils/choices.js";
import { RunSubcommand } from "../../../utils/subcommands.js";
import { builder as lookupBuilder } from "./lookup.js";
import { builder as lovBuilder } from "./lov.js";
import { builder as postBuilder } from "./post.js";
import { builder as senddmBuilder } from "./senddm.js";
import { builder as statusBuilder } from "./status.js";
import { builder as stickyBuilder } from "./sticky.js";
import { builder as verifyBuilder } from "./verify.js";

const command: Command = {
	data: new SlashCommandBuilder()
		.setName("admin")
		.setDescription("Admin tools: lookups, posts, stickies, breaks and verification")
		.setContexts(InteractionContextType.Guild)
		.setDefaultMemberPermissions(PermissionFlagsBits.Administrator)

		.addSubcommand(lookupBuilder)
		.addSubcommand(senddmBuilder)
		.addSubcommand(statusBuilder)
		.addSubcommandGroup(postBuilder)
		.addSubcommandGroup(verifyBuilder)
		.addSubcommandGroup(lovBuilder)
		.addSubcommandGroup(stickyBuilder),

	autocomplete: Suggest({ break: (typed, { guildId }) => GetBreakChoices(guildId, typed) }),

	execute: (interaction) => RunSubcommand(import.meta.url, interaction),
};

export default command;
