import { REST, Routes } from "discord.js";
import { commands } from "./commands/index.js";
import { loadRegisterConfig } from "./config.js";

const { token, clientId, guildId } = loadRegisterConfig();
const rest = new REST({ version: "10" }).setToken(token);

await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: commands.map((c) => c.data) });
console.log(`${commands.length} command terdaftar di server ${guildId}: ${commands.map((c) => "/" + c.data.name).join(" ")}`);
