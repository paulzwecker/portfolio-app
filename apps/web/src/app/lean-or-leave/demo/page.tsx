import { PublishedDemo } from "./published-demo";
export const metadata = {
  title: "Werksstudie · Lean or Leave",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default function DemoPage() {
  return <PublishedDemo />;
}
