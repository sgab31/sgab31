import { RuleActionRegistry } from "../RuleActionRegistry";
import { replaceAction } from "./replace";
import { setIfEmptyAction } from "./setIfEmpty";
import { ensureListAction } from "./ensureList";
import { fromFilenameAction } from "./fromFilename";
import { fromPathSegmentAction } from "./fromPathSegment";

export function createDefaultRegistry(): RuleActionRegistry {
  const registry = new RuleActionRegistry();
  registry.register(replaceAction);
  registry.register(setIfEmptyAction);
  registry.register(ensureListAction);
  registry.register(fromFilenameAction);
  registry.register(fromPathSegmentAction);
  return registry;
}
