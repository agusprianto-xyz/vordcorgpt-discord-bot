import { about } from "./about.js";
import { announce } from "./announce.js";
import { ask } from "./ask.js";
import { automod } from "./automod.js";
import { changelog } from "./changelog.js";
import { clear } from "./clear.js";
import { explainCode } from "./explain-code.js";
import { feedback } from "./feedback.js";
import { fixCode } from "./fix-code.js";
import { help } from "./help.js";
import { image } from "./image.js";
import { invite } from "./invite.js";
import { joke } from "./joke.js";
import { model } from "./model.js";
import { ban, kick, mute, unban, unmute, unwarn, warn, warnings } from "./moderation.js";
import { ping } from "./ping.js";
import { poll } from "./poll.js";
import { promptHelper } from "./prompt-helper.js";
import { quiz } from "./quiz.js";
import { reset } from "./reset.js";
import { rewrite } from "./rewrite.js";
import { serverinfo } from "./serverinfo.js";
import { status } from "./status.js";
import { summarize } from "./summarize.js";
import { support } from "./support.js";
import { tip } from "./tip.js";
import { translate } from "./translate.js";
import type { Command } from "./types.js";
import { userinfo } from "./userinfo.js";

export const commands: readonly Command[] = [
  ask, image, translate, summarize, rewrite, explainCode, fixCode, promptHelper, model, reset,
  quiz, joke, tip, poll, feedback, invite,
  about, changelog, status, serverinfo, userinfo, support, ping, help,
  announce, clear, warn, warnings, unwarn, mute, unmute, kick, ban, unban, automod,
];
export type { Command, Ctx } from "./types.js";
