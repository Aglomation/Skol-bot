import { GetSchools, RefreshSchools } from "../../features/schools.js";

const repeating: Repeating = {
	data: { clockTime: "00:00", immediate: true },
	async execute() {
		const hasNumbers = Object.keys(await GetSchools()).length > 0;
		const isMidnightRun = new Date().getHours() === 0;
		if (!hasNumbers || isMidnightRun) await RefreshSchools();
	},
};

export default repeating;
