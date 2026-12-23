import { MixerControls } from "./mixer-controls";
import { mixerSchedules } from "./mixer-schedule";

// Only the six small timelines cross the server/client boundary.
const schedules = mixerSchedules();

export function MixerTrial() {
  return <MixerControls schedules={schedules} />;
}
