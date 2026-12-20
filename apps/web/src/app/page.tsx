import { Account } from "@/components/app/account";
import { ArrowUpRight, Orbit } from "lucide-react";
import { ThemeSelector } from "@/components/app/theme-selector";
import { AppCover as DefaultCover } from "./app-cover";
import { LandingBookmark } from "./landing-bookmark";
import { PlantCover } from "./plants/cover";

export const metadata = { title: "Personal Universe · Apps" };

const apps = [
  {
    id: "portfolio",
    name: "Portfolio Research",
    category: "Investing",
  },
  {
    id: "lf-detail",
    name: "LF Detail",
    category: "Car detailing",
  },
  {
    id: "lean-or-leave",
    name: "Lean or Leave",
    category: "Simulation",
  },
  {
    id: "stud-finder",
    name: "StudFinder",
    category: "Coming soon",
  },
  {
    id: "plants",
    name: "Blattwerk",
    category: "Plant care",
  },
] as const;

function AppCover({ app }: { app: (typeof apps)[number]["id"] }) {
  return app === "plants" ? <PlantCover /> : <DefaultCover app={app} />;
}

export default function AppHub() {
  return (
    <div className="mx-auto max-w-6xl px-5 pb-10 sm:px-10">
      <LandingBookmark />
      <header className="flex flex-wrap items-center justify-between gap-2 border-b py-5 sm:py-7">
        <div className="flex items-center gap-1.5 text-sm sm:gap-2 sm:text-lg font-bold tracking-tight">
          <Orbit aria-hidden="true" className="size-6 sm:size-7 text-primary" />
          Personal Universe
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          <ThemeSelector />
          <Account />
        </div>
      </header>
      <main>
        <h1 className="mt-8 mb-6 text-4xl font-semibold tracking-[-.05em] sm:mt-16 sm:mb-9 sm:text-5xl">
          Your apps
        </h1>
        <div className="grid gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
          {apps.map((app) => (
            // The Portfolio landing page is a static document served through the proxy.
            <a
              key={app.id}
              href={`/${app.id}`}
              aria-labelledby={app.id}
              className="group overflow-hidden rounded-3xl border bg-card shadow-sm motion-safe:transition motion-safe:hover:-translate-y-1 hover:shadow-lg"
            >
              <AppCover app={app.id} />
              <div className="p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
                      {app.category}
                    </span>
                    <h2
                      id={app.id}
                      className="mt-1 text-xl xl:text-2xl font-semibold tracking-tight"
                    >
                      {app.name}
                    </h2>
                  </div>
                  <span className="grid size-10 shrink-0 place-items-center rounded-full border group-hover:bg-muted">
                    <ArrowUpRight aria-hidden="true" className="size-5" />
                  </span>
                </div>
              </div>
            </a>
          ))}
        </div>
      </main>
    </div>
  );
}
