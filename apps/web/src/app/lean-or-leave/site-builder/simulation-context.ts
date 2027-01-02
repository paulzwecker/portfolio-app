import type { Diagnosis } from "./diagnostic-report";
import { createContext } from "react";
import type { SimulationRequest } from "./assistant-types";
import type { BacklogEntry } from "./assistant-backlog";

// Bridge a proposal, never a worker or a writable plan, between the drawer
// and Simulate. Ordinary experiments also work without a chat session.
export const SimulationContext = createContext<{
  register: (report: Diagnosis | undefined) => void;
  explain: () => void;
  registerTape?: (answer: string) => () => void;
  registerWait?: (answer: string) => () => void;
  explainWait?: (text: string, answer: string) => void;
  preview: boolean;
  busy: boolean;
  proposal?: SimulationRequest;
  revision: boolean;
  pending: number;
  discuss: (draft: SimulationRequest) => void;
  clear: () => void;
  add: (rows: BacklogEntry[]) => string;
  showBacklog: () => void;
} | null>(null);
