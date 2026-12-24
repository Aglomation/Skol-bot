import { SkipPronouns } from "../../features/verify/questions.js";

const button: Button = {
	data: { customId: "rolesskip" },
	execute: (interaction: GuildButtonInteraction) => SkipPronouns(interaction, "roles"),
};

export default button;
