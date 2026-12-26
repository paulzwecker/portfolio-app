import {
  calculateStudy,
  SimulationIssue,
  type StudyRequest,
  type StudyReply,
} from "./study-results";

self.onmessage = ({ data }: MessageEvent<StudyRequest>) => {
  try {
    self.postMessage(calculateStudy(data) satisfies StudyReply);
  } catch (error) {
    self.postMessage({
      inputIssue: error instanceof SimulationIssue,
      error:
        error instanceof Error
          ? error.message
          : "The experiment could not be calculated.",
    } satisfies StudyReply);
  }
};
