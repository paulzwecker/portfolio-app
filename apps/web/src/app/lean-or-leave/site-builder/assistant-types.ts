import type { components } from "@portfolio/contracts";
export type ChatTarget = components["schemas"]["TwinChatTarget"];
export type ChatChange = components["schemas"]["TwinChatChange"];
export type AssistantMessage = {
  role: "user" | "assistant";
  text: string;
  hasImage?: boolean;
};
export type ReviewChange = {
  id: string;
  label: string;
  before: string;
  after: string;
  impact: string;
  reason: string;
  assumption: boolean;
  kind: "add" | "edit" | "remove";
  conflict?: string;
};
export type AssistantProps = {
  context: string;
  onMap?: (notes: string, image: string) => void;
  reveal?: { id: string };
  targets: ChatTarget[];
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
  ) => Promise<boolean>;
  onCancel: () => void;
  onClear: () => void;
};
