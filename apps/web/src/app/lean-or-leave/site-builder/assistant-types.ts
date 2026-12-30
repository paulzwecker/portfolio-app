import type { RackSelection } from "./rack-selection";
import type { Finding } from "./intake-summary";
import type { conversationStarters } from "./assistant-starters";
import type { BacklogBoard } from "./assistant-backlog";
import type { components } from "@portfolio/contracts";
export type SimulationRequest = components["schemas"]["TwinSimulationRequest"];
export type ChatTarget = components["schemas"]["TwinChatTarget"];
export type NumericChange = components["schemas"]["TwinChatChange"];
// Captured locally after validating the reply. Never accept coordinates
// from a provider as the user's current Front view selection.
export type ObjectChange = components["schemas"]["TwinObjectChange"] & {
  rackSelection?: RackSelection;
};
export type GraphOperation = components["schemas"]["TwinProcessOperation"];
export type ProcessChange = components["schemas"]["TwinProcessChange"];
export type ChatChange = ObjectChange | NumericChange | ProcessChange;

// Imported ids may contain separators used by target paths and lists.
export function targetId(...parts: string[]) {
  return parts
    .map((part) =>
      part.replaceAll("%", "%25").replaceAll(":", "%3A").replaceAll(",", "%2C"),
    )
    .join(":");
}
export type AssistantMessage = {
  local?: boolean;
  role: "user" | "assistant";
  text: string;
  hasImage?: boolean;
};
export type ReviewChange = {
  action?: boolean;
  id: string;
  label: string;
  before: string;
  after: string;
  impact: string;
  reason: string;
  assumption: boolean;
  kind: "add" | "edit" | "remove";
  conflict?: string;
  inputError?: string;
  note?: string;
  edited?: boolean;
  dependsOn?: string[];
};
export type AssistantProps = {
  field?: {
    label: string;
    attached: boolean;
    attach: () => boolean;
    clear: () => void;
  };
  board: BacklogBoard;
  preview?: boolean;
  emptyMap: boolean;
  starters: ReturnType<typeof conversationStarters>;
  gaps: Finding[];
  onFinding: (item: Finding) => void;
  section: string;
  context: string;
  onMap?: (notes: string, image: string) => void;
  reveal?: { id: string };
  experiment?: SimulationRequest;
  discussingExperiment?: SimulationRequest;
  onExperiment: () => void;
  targets: ChatTarget[];
  targetsFor?: (
    text: string,
    image?: string,
    floorPlan?: boolean,
  ) => ChatTarget[];
  savedQueries?: boolean;
  messages: AssistantMessage[];
  questions: string[];
  changes: ReviewChange[];
  selected?: string;
  discussing?: string;
  follow: boolean;
  busy: boolean;
  error?: string;
  canUndo: boolean;
  onUndo: () => void;
  onFollow: (follow: boolean) => void;
  onSelect: (id: string) => void;
  onAccept: (id?: string) => void;
  onDecline: (id?: string) => void;
  onDiscuss: (id?: string) => void;
  onSend: (
    text: string,
    image: string | undefined,
    includeContext: boolean,
    floorPlan?: boolean,
  ) => Promise<boolean>;
  onCancel: () => void;
  onClear: () => void;
};
