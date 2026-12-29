/**
 * Which model provider BitBull leans on: SayGM (one key, a catalogue of models, you pick) or
 * AskLinus (asklinus.ai: one model id, and AskLinus routes each request to the model that fits
 * it). Both can be set at once and every model picker offers both; this only decides the
 * defaults: the model a new chat starts on, where background work (titles, summaries) runs,
 * and which balance the header shows.
 *
 * The owner chooses under Settings → Configuration (MODEL_PROVIDER). A provider with no key
 * can't be the main one, so an install with only one of the two keys just uses that one.
 * No imports beyond config: engines, models and routes all read this.
 */
import { config } from "./config.js";

export type ProviderId = "saygm" | "asklinus";
export const ASKLINUS_PREFIX = "asklinus/";
/** AskLinus's own id for a BitBull model id, or null when the model isn't an AskLinus one. */
export const asklinusModelId = (id: string) => (id.startsWith(ASKLINUS_PREFIX) ? id.slice(ASKLINUS_PREFIX.length) : null);

export function mainProvider(): ProviderId {
  const s = !!config.saygm.apiKey;
  const a = !!config.asklinus.apiKey;
  if (a && !s) return "asklinus";
  if (s && !a) return "saygm";
  return config.asklinus.main ? "asklinus" : "saygm";
}
export const providerName = (p: ProviderId = mainProvider()) => (p === "asklinus" ? "AskLinus" : "SayGM");
/** Is there any key to run a model with at all? */
export const anyProvider = () => !!config.saygm.apiKey || !!config.asklinus.apiKey;

/** The model a new chat, schedule or bot starts on when nothing else names one. */
export const defaultModel = () => (mainProvider() === "asklinus" ? `${ASKLINUS_PREFIX}${config.asklinus.model}` : config.agent.defaultModel);
/** The model titles and other cheap background work run on (unless Ditto Router was chosen for that). */
export const smallModel = () => (mainProvider() === "asklinus" ? `${ASKLINUS_PREFIX}${config.asklinus.model}` : config.agent.smallModel);
