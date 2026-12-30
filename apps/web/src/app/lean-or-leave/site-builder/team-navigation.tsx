import {
  Factory,
  Warehouse,
  FlaskConical,
  Truck,
  Microscope,
  SlidersHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import type { Site } from "./model";

export const teamPages = {
  Production: { label: "Production", Icon: Factory },
  Warehouse: { label: "Warehouse", Icon: Warehouse },
  Lab: { label: "Lab", Icon: FlaskConical },
  vehicles: { label: "Transport vehicles", Icon: Truck },
  devices: { label: "Lab equipment", Icon: Microscope },
  settings: { label: "Shift settings", Icon: SlidersHorizontal },
};
export type TeamPage = keyof typeof teamPages;

export function TeamNavigation({
  site,
  page,
  select,
  collapsed,
  toggle,
}: {
  site: Site;
  page: TeamPage;
  select: (page: TeamPage) => void;
  collapsed: boolean;
  toggle: () => void;
}) {
  const count = (id: TeamPage) => {
    switch (id) {
      case "Production":
        return site.people.length;
      case "Lab":
      case "Warehouse":
        return site.teams?.[id]?.length;
      case "vehicles":
      case "devices": {
        const list =
          (id === "vehicles" ? site.vehicles : site.labDevices) ?? [];
        return list.length
          ? list.filter((r) => r.status === "available").length +
              " / " +
              list.length
          : 0;
      }
    }
  };
  function item(id: TeamPage) {
    const { Icon, label } = teamPages[id];
    const value = count(id);
    return (
      <button
        type="button"
        key={id}
        title={label}
        aria-label={label}
        aria-pressed={page === id}
        onClick={() => select(id)}
      >
        <Icon size={17} />
        <span>{label}</span>
        {value !== undefined && <small>{value}</small>}
      </button>
    );
  }
  return (
    <nav className="sbt-nav" aria-label="People and resources">
      <div>
        <h2>People</h2>
        <button
          type="button"
          className="sbt-collapse"
          onClick={toggle}
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Expand people menu" : "Collapse people menu"}
        >
          {collapsed ? (
            <PanelLeftOpen size={17} />
          ) : (
            <PanelLeftClose size={17} />
          )}
        </button>
      </div>
      <div>
        {item("Production")}
        {item("Warehouse")}
        {item("Lab")}
      </div>
      <div>
        <h3>Resources</h3>
        {item("vehicles")}
        {item("devices")}
      </div>
      <div>{item("settings")}</div>
    </nav>
  );
}
