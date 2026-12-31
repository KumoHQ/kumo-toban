import { Stack } from "expo-router";
import { fireEvent, renderRouter, screen } from "expo-router/testing-library";

import { shortDate } from "@/lib/time";

import { groupProjects, projectDates, ProjectsScreen } from "./projects";

type Project = Parameters<typeof groupProjects>[0][number];

const mockQuery = jest.fn();
jest.mock("convex/react", () => {
  const { getFunctionName } = jest.requireActual("convex/server");
  return { useQuery: (query: unknown, args: unknown) => mockQuery(getFunctionName(query), args) };
});
jest.mock("@/lib/active-workspace", () => ({ useActiveWorkspace: () => ({ active: { _id: "w1", name: "Acme" } }) }));

afterEach(() => jest.clearAllMocks());

function project(overrides: Omit<Partial<Project>, "_id"> & { _id: string }) {
  return {
    name: overrides._id,
    color: "#5e6ad2",
    status: "in_progress",
    progress: 40,
    issueCount: 30,
    completedIssueCount: 12,
    lead: null,
    isPrivate: false,
    ...overrides,
  } as Project;
}

async function renderProjects(rows: Project[]) {
  mockQuery.mockImplementation((name: string) => (name === "projects:list" ? rows : undefined));
  await renderRouter(
    { _layout: () => <Stack />, "projects/index": ProjectsScreen, "projects/[id]": () => null },
    { initialUrl: "/projects" },
  );
}

const titled = (sections: ReturnType<typeof groupProjects>) => sections.map(({ name, data }) => [name, data.map((p) => p._id)]);
const headers = () => screen.getAllByRole("header").map((header) => header.props.accessibilityLabel ?? header.props.children);

test("one group per status, each in the backend's order; each tab shows its own", () => {
  const rows = [
    project({ _id: "a", status: "paused" }),
    project({ _id: "b", status: "planned" }),
    project({ _id: "c", status: "cancelled" }),
    project({ _id: "d", status: "in_progress" }),
    project({ _id: "e", status: "completed" }),
    project({ _id: "f", status: "planned" }),
  ];
  const active = [
    ["In progress", ["d"]],
    ["Planned", ["b", "f"]],
    ["Paused", ["a"]],
  ];
  expect(titled(groupProjects(rows, "active"))).toEqual(active);
  expect(titled(groupProjects(rows, "completed"))).toEqual([["Completed", ["e"]]]);
  expect(titled(groupProjects(rows, "all"))).toEqual([...active, ["Completed", ["e"]], ["Cancelled", ["c"]]]);
});

test("dates: due, was once that has passed or the project is over, from and to while planned", () => {
  const now = new Date(2026, 10, 14, 15).getTime();
  const [start, target, past] = [new Date(2026, 10, 20), new Date(2026, 11, 5), new Date(2026, 10, 1)].map((date) => date.getTime());
  const dates = (status: Project["status"], startDate?: number, targetDate?: number) => projectDates({ status, startDate, targetDate }, now);
  expect(dates("in_progress", start, target)).toBe("Due Dec 5");
  expect(dates("in_progress", start, past)).toBe("Was Nov 1");
  expect(dates("completed", start, target)).toBe("Was Dec 5");
  expect(dates("planned", start, target)).toBe("Nov 20 to Dec 5");
  expect(dates("planned", start)).toBe("From Nov 20");
  expect(dates("planned")).toBeNull();
});

test("a row shows the progress, target date and lead, and says the status; the tabs switch what is listed", async () => {
  const targetDate = new Date(2030, 0, 5).getTime();
  await renderProjects([
    project({ _id: "p1", name: "Payments", targetDate, lead: { _id: "u1", name: "Asha", email: "asha@test.dev", avatarUrl: undefined } as unknown as Project["lead"] }),
    project({ _id: "p2", name: "Old site", status: "completed", issueCount: 4, completedIssueCount: 4 }),
  ]);
  expect(mockQuery).toHaveBeenLastCalledWith("projects:list", { workspaceId: "w1" });
  expect(headers()).toEqual(["In progress, 1"]);
  const due = `Due ${shortDate(targetDate, Date.now())}`;
  expect(screen.getByRole("button", { name: `Payments, In progress, 12 of 30 done, ${due}, lead Asha` })).toBeOnTheScreen();
  expect(screen.getByText("12 of 30 done")).toBeOnTheScreen();
  expect(screen.getByText(due)).toBeOnTheScreen();
  expect(screen.queryByText("Old site")).toBeNull();

  await fireEvent.press(screen.getByRole("tab", { name: "All" }));
  expect(headers()).toEqual(["In progress, 1", "Completed, 1"]);
  expect(screen.getByRole("button", { name: "Old site, Completed, 4 of 4 done" })).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole("tab", { name: "Completed" }));
  expect(headers()).toEqual(["Completed, 1"]);
});

test("says when a tab has no projects", async () => {
  await renderProjects([project({ _id: "p1", status: "cancelled" })]);
  expect(screen.getByText("No active projects")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("tab", { name: "Completed" }));
  expect(screen.getByText("Nothing completed yet")).toBeOnTheScreen();

  await renderProjects([]);
  await fireEvent.press(screen.getByRole("tab", { name: "All" }));
  expect(screen.getByText("No projects yet")).toBeOnTheScreen();
});

test("tapping a row opens the project in this tab", async () => {
  await renderProjects([project({ _id: "p1", name: "Payments" })]);
  await fireEvent.press(screen.getByRole("button", { name: "Payments, In progress, 12 of 30 done" }));
  expect(screen).toHavePathname("/projects/p1");
});
