import { render, screen, fireEvent } from "@testing-library/react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";

import { mediaBlockHtml, mentionSpanHtml } from "@kumo-toban/backend/convex/lib/commentMedia";
import { sanitizeHtml } from "@kumo-toban/backend/convex/lib/sanitizeHtml";

import { RichText, RichTextContext, RichTextProvider } from "./rich-text";

jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(async () => ({})) }));
jest.mock("expo-image", () => {
  const { View } = jest.requireActual("react-native");
  return { Image: (props: object) => <View testID="expo-image" {...props} /> };
});
const push = jest.spyOn(router, "push").mockImplementation(() => {});

afterEach(() => jest.clearAllMocks());

const webUrl = "https://kumo.example.com/acme/issue/KUMO-1";

async function renderHtml(html: string) {
  await render(
    <RichTextProvider>
      <RichTextContext value={{ webUrl, workspaceId: "w1" }}>
        <RichText html={html} width={320} />
      </RichTextContext>
    </RichTextProvider>,
  );
}

test("a mention is a chip that opens the person sheet", async () => {
  await renderHtml('<p>Hi <span data-type="mention" data-id="u1" data-label="Omar Rao">@Omar Rao</span>!</p>');
  await fireEvent.press(screen.getByRole("link", { name: "@Omar Rao" }));
  expect(push).toHaveBeenCalledWith({ pathname: "/person", params: { id: "u1", name: "Omar Rao", workspaceId: "w1" } });
});

test("a task list shows read-only checkboxes with their text, not bullets", async () => {
  await renderHtml(
    '<ul data-type="taskList">' +
      '<li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Write tests</p></div></li>' +
      '<li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Ship it</p></div></li>' +
      "</ul>",
  );
  const [done, open] = screen.getAllByRole("checkbox");
  expect(done).toHaveAccessibleName("Write tests");
  expect(done).toBeChecked();
  expect(open).toHaveAccessibleName("Ship it");
  expect(open).not.toBeChecked();
  expect(screen.queryByText("•")).toBeNull();
});

test("a table becomes an Open on web link to the issue's page", async () => {
  await renderHtml("<p>Before</p><table><tbody><tr><td>Secret cell</td></tr></tbody></table>");
  expect(screen.queryByText("Secret cell")).toBeNull();
  await fireEvent.press(screen.getByRole("link", { name: "Open table on web" }));
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(webUrl);
});

test("links open in the in-app browser over http(s) only", async () => {
  await renderHtml(
    '<p><a href="https://example.com/a">web</a> <a href="javascript:alert(1)">script</a> <a href="mailto:a@b.co">mail</a> <a href="kumotoban://x">app</a></p>',
  );
  await fireEvent.press(screen.getByText("web"));
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith("https://example.com/a");
  for (const text of ["script", "mail", "app"]) await fireEvent.press(screen.getByText(text));
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledTimes(1);
});

test("a file chip opens its file in the browser", async () => {
  await renderHtml(
    '<p><a data-type="file-attachment" href="https://files.example/spec.pdf" data-file-name="spec.pdf" data-file-size="10" data-mime-type="application/pdf">spec.pdf (10 B)</a></p>',
  );
  await fireEvent.press(screen.getByRole("link", { name: "File spec.pdf" }));
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith("https://files.example/spec.pdf");
});

test("a video is a tile that opens the one full-screen player", async () => {
  const src = "https://files.example/demo.mp4";
  await renderHtml(
    `<div src="${src}" data-file-name="demo.mp4" data-type="video-attachment"><video src="${src}" controls="true"></video>` +
      `<a href="${src}" download="demo.mp4">demo.mp4 (1 MB) — download</a></div>`,
  );
  expect(screen.queryByText(/download/)).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Play video demo.mp4" }));
  expect(push).toHaveBeenCalledWith({ pathname: "/video", params: { uri: src } });
});

test("an image is drawn with expo-image and opens the zoom viewer", async () => {
  const src = "https://files.example/shot.png";
  await renderHtml(`<img src="${src}" alt="shot.png">`);
  expect(screen.getByTestId("expo-image").props.source).toEqual({ uri: src });
  await fireEvent.press(screen.getByRole("imagebutton", { name: "Image shot.png" }));
  expect(push).toHaveBeenCalledWith({ pathname: "/image", params: { uri: src, alt: "shot.png" } });
});

test("markdown task items (MCP, the API) get the same read-only checkboxes", async () => {
  await renderHtml(
    '<ul>\n<li><input checked="" disabled="" type="checkbox"> Write tests</li>\n<li><input disabled="" type="checkbox"> Ship it</li>\n</ul>' +
      "<ul><li>Plain bullet</li></ul>",
  );
  const [done, open] = screen.getAllByRole("checkbox");
  expect(done).toHaveAccessibleName("Write tests");
  expect(done).toBeChecked();
  expect(open).toHaveAccessibleName("Ship it");
  expect(open).not.toBeChecked();
  expect(screen.getAllByRole("checkbox")).toHaveLength(2);
  expect(screen.getByText("Plain bullet")).toBeOnTheScreen();
});

test("images and videos load only over http(s)", async () => {
  await renderHtml(
    '<img src="file:///etc/passwd" alt="a"><img src="kumotoban://x" alt="b">' +
      '<div src="javascript:alert(1)" data-file-name="v.mp4" data-type="video-attachment"></div>',
  );
  expect(screen.queryByTestId("expo-image")).toBeNull();
  expect(screen.queryByRole("imagebutton")).toBeNull();
  expect(screen.queryByRole("button", { name: /Play video/ })).toBeNull();
});

test("HTML stored through the backend's sanitizer still draws: mention, image, video, file chip, task lists", async () => {
  const files = "https://files.example";
  const stored = sanitizeHtml(
    `<p>Hi ${mentionSpanHtml("u1", "Omar Rao")}</p>` +
      mediaBlockHtml(`${files}/shot.png`, "shot.png", "image/png", 10) +
      mediaBlockHtml(`${files}/demo.mp4`, "demo.mp4", "video/mp4", 10) +
      `<p>${mediaBlockHtml(`${files}/spec.pdf`, "spec.pdf", "application/pdf", 10)}</p>` +
      '<ul data-type="taskList"><li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Write tests</p></div></li></ul>' +
      '<ul>\n<li><input checked="" disabled="" type="checkbox"> Ship it</li>\n</ul>' +
      "<ul><li><p>Plain bullet</p></li></ul>" +
      `<table style="min-width: 50px"><colgroup><col style="min-width: 25px"></colgroup><tbody><tr><td colspan="1" rowspan="1"><p>Cell</p></td></tr></tbody></table>`,
  );
  await renderHtml(stored);
  await fireEvent.press(screen.getByRole("link", { name: "@Omar Rao" }));
  expect(push).toHaveBeenCalledWith({ pathname: "/person", params: { id: "u1", name: "Omar Rao", workspaceId: "w1" } });
  expect(screen.getByTestId("expo-image").props.source).toEqual({ uri: `${files}/shot.png` });
  await fireEvent.press(screen.getByRole("button", { name: "Play video demo.mp4" }));
  expect(push).toHaveBeenCalledWith({ pathname: "/video", params: { uri: `${files}/demo.mp4` } });
  await fireEvent.press(screen.getByRole("link", { name: "File spec.pdf" }));
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(`${files}/spec.pdf`);
  const [tiptap, markdown] = screen.getAllByRole("checkbox");
  expect(tiptap).toHaveAccessibleName("Write tests");
  expect(tiptap).toBeChecked();
  expect(markdown).toHaveAccessibleName("Ship it");
  expect(markdown).toBeChecked();
  expect(screen.getAllByRole("checkbox")).toHaveLength(2);
  expect(screen.getByText("Plain bullet")).toBeOnTheScreen();
  expect(screen.queryByText("Cell")).toBeNull();
  await fireEvent.press(screen.getByRole("link", { name: "Open table on web" }));
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(webUrl);
});
