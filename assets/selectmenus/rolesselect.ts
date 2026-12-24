import { AnswerQuestion } from "../../features/verify/questions.js";

const selectMenu: SelectMenu = {
	data: { customId: "rolesselect" },
	execute: (interaction: GuildSelectInteraction) => AnswerQuestion(interaction, "roles"),
};

export default selectMenu;
