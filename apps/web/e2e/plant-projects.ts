import { randomUUID } from "node:crypto";
import { test, type Page } from "@playwright/test";
import type { Project } from "../src/app/lean-or-leave/site-builder/project-model";

export async function projectStore(page: Page) {
  const projects = new Map<string, Project>();
  await page.route("**/api/lean-or-leave/projects**", async (route) => {
    const req = route.request();
    const id = new URL(req.url()).pathname.split("/projects/")[1];
    if (req.method() === "GET") {
      return route.fulfill({
        json: id ? projects.get(id) : Array.from(projects.values()),
      });
    }
    const before = projects.get(id);
    const key = id ?? randomUUID();
    const data = req.postDataJSON();
    if (before && before.revision !== data.revision)
      return route.fulfill({ status: 409 });
    const project: Project = {
      kind: "work",
      name: data.name,
      document: data.document,
      id: key,
      work_id: key,
      parent_id: null,
      revision: (before?.revision ?? 0) + 1,
      shared: false,
      updated_at: new Date().toISOString(),
    };
    projects.set(key, project);
    return route.fulfill({ json: project });
  });
  return projects;
}

export async function plantFixture(page: Page) {
  // Only the disposable PostgreSQL browser harness opts into real project writes.
  const database =
    process.env.LEAN_TEST_PROJECTS === "1" &&
    new URL(test.info().project.use.baseURL!).hostname === "127.0.0.1";
  const projects = database ? undefined : await projectStore(page);
  async function read(id: string): Promise<Project> {
    if (projects) return projects.get(id)!;
    return page.evaluate(async (key) => {
      const response = await fetch("/api/lean-or-leave/projects/" + key, {
        cache: "no-store",
      });
      if (!response.ok) throw Error("Could not read the private project.");
      return response.json();
    }, id);
  }
  return { read, suffix: database ? " " + randomUUID().slice(0, 8) : "" };
}
