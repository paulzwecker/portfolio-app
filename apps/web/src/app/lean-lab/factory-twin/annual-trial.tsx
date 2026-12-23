import { AnnualControls } from "./annual-controls";
import { annualPlan } from "./annual-plan";

const plan = annualPlan();

export function AnnualTrial() {
  return <AnnualControls plan={plan} />;
}
