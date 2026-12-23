import type {
  ChatInputCommandInteraction,
  Client,
  ModalSubmitInteraction,
  RESTPostAPIChatInputApplicationCommandsJSONBody,
} from "discord.js";
import type { Config } from "../config.js";
import type { SiteCheck } from "../health.js";
import type { WarningStore } from "../moderation/store.js";
import type { BotState, CooldownGroup } from "../state.js";
import type { VordcorApi } from "../vordcor.js";

export interface Ctx {
  config: Config;
  state: BotState;
  warnings: WarningStore;
  api: VordcorApi;
  client: Pick<Client, "ws">;
  commands: readonly Command[];
  startedAt: number;
  checkSite: (url: string) => Promise<SiteCheck>;
  /** Sumber angka acak (0..1). Bisa diganti di tes. */
  random?: () => number;
}

export interface Command {
  data: RESTPostAPIChatInputApplicationCommandsJSONBody;
  /**
   * Command AI: dijaga channel yang diizinkan, satu permintaan aktif per pengguna, cooldown,
   * dan di-defer otomatis (execute/handleModal memakai editReply/followUp). Tanpa field ini command berjalan apa adanya.
   */
  cooldown?: CooldownGroup;
  /**
   * Command yang membuka form (modal). execute() hanya menampilkan form; pekerjaan sebenarnya ada di handleModal().
   * Untuk command AI, channel dan cooldown sudah dicek sebelum form tampil, lalu dijaga penuh saat form dikirim.
   */
  modal?: boolean;
  execute(interaction: ChatInputCommandInteraction, ctx: Ctx): Promise<void>;
  /** customId modal harus diawali nama command, mis. "feedback:bug". */
  handleModal?(interaction: ModalSubmitInteraction, ctx: Ctx): Promise<void>;
}
