import { OwnerArea } from "@/components/app/owner-area";
import { identity } from "@/lib/identity";
import { Builder } from "@/app/lean-or-leave/site-builder/builder";

export const metadata = {
  title: "My plants · Factory Twin",
  referrer: "no-referrer",
};

// Unlike the public example, this route also requires the owner's session
// for the project picker and any browser-local floor plans.
export default function MyPlants() {
  const config = identity();
  return (
    <OwnerArea>
      <Builder
        privateHome
        publishing={config.mode === "clerk" && !config.enrollmentOnly}
      />
    </OwnerArea>
  );
}
