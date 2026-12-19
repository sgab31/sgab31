import type { RuleAction, RuleActionInput, RuleActionResult } from "../types";

export class RuleActionRegistry {
  private actions = new Map<string, RuleAction>();

  register(action: RuleAction): void {
    this.actions.set(action.name, action);
  }

  execute(mode: string, input: RuleActionInput): RuleActionResult {
    const action = this.actions.get(mode);
    if (!action) {
      return { changed: false, label: `action inconnue : ${mode}` };
    }
    return action.execute(input);
  }

  names(): string[] {
    return Array.from(this.actions.keys()).sort();
  }
}
