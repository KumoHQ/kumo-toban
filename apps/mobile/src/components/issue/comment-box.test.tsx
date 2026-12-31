import * as Sentry from "@sentry/react-native";
import { ConvexError } from "convex/values";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { File } from "expo-file-system";
import { ImageManipulator } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import * as Network from "expo-network";
import { Alert, type AlertButton } from "react-native";

import { configureCrashReporting } from "@/lib/crash";

import { CommentBox } from "./comment-box";

const mockQuery = jest.fn();
const mockMutations: Record<string, jest.Mock> = {};
const mockMutation = (run: jest.Mock) => Object.assign(run, { withOptimisticUpdate: () => run });
jest.mock("convex/react", () => {
  const { getFunctionName } = jest.requireActual("convex/server");
  return {
    useQuery: (query: unknown, args: unknown) => mockQuery(getFunctionName(query), args),
    useMutation: (mutation: unknown) => (mockMutations[getFunctionName(mutation)] ??= mockMutation(jest.fn(async () => null))),
  };
});
jest.mock("expo-image", () => ({ Image: () => null }));
jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));
jest.mock("expo-image-manipulator", () => ({ ImageManipulator: { manipulate: jest.fn() }, SaveFormat: { JPEG: "jpeg" } }));
jest.mock("expo-file-system", () => ({ File: jest.fn() }));
jest.mock("expo-network", () => ({ getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })) }));

const members = [
  { userId: "u2", user: { _id: "u2", name: "Omar Rao", email: "omar@example.com", avatarUrl: null } },
  { userId: "u3", user: { _id: "u3", name: "Ann Lee", email: "ann@acme.com", avatarUrl: null } },
  { userId: "u9", user: null },
];
const mention = '<span data-type="mention" data-id="u2" data-label="Omar Rao">@Omar Rao</span>';
/** What the send did, in order: the phone's resize and save, then the server calls. */
const steps: string[] = [];
let alert: jest.SpyInstance;
const onSent = jest.fn();
const onWriting = jest.fn();

beforeEach(() => {
  steps.length = 0;
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  mockQuery.mockImplementation((name: string) => (name === "members:list" ? members : undefined));
  jest.mocked(ImageManipulator.manipulate).mockImplementation((uri) => {
    steps.push(`manipulate ${uri}`);
    const context = {
      resize: (size: object) => (steps.push(`resize ${JSON.stringify(size)}`), context),
      renderAsync: async () => ({
        saveAsync: async (options: object) => (steps.push(`save ${JSON.stringify(options)}`), { uri: `${uri}.out.jpg` }),
      }),
    };
    return context as unknown as ReturnType<typeof ImageManipulator.manipulate>;
  });
  jest.mocked(File).mockImplementation(
    (uri) =>
      ({
        size: 345_678,
        upload: async (url: string, options: object) => {
          steps.push(`upload ${uri} to ${url} ${JSON.stringify(options)}`);
          return { status: 200, body: JSON.stringify({ storageId: `st-${steps.length}` }), headers: {} };
        },
      }) as unknown as File,
  );
  mockMutations["attachments:generateUploadUrl"] = jest.fn(async () => (steps.push("generateUploadUrl"), "https://upload.example"));
  mockMutations["attachments:resolveStorageUrl"] = jest.fn(async ({ issueId, storageId }) => (steps.push(`resolve ${storageId} for ${issueId}`), `https://cdn.example/${storageId}`));
  mockMutations["comments:create"] = jest.fn(async () => (steps.push("create"), "c9"));
});
afterEach(() => jest.clearAllMocks());

const input = () => screen.getByLabelText("Comment");
const send = () => screen.getByRole("button", { name: "Send comment" });
/** The comment box with the field in focus, which brings out its buttons. */
async function openBox() {
  await render(<CommentBox issueId={"i1" as never} workspaceId={"w1" as never} onSent={onSent} onWriting={onWriting} />);
  await fireEvent(input(), "focus");
}
/** Answers the Add photo choice with `choice`. */
async function choose(choice: string) {
  await fireEvent.press(screen.getByRole("button", { name: "Add photo" }));
  const [title, , buttons] = alert.mock.lastCall as [string, undefined, AlertButton[]];
  expect(title).toBe("Add photo");
  expect(buttons.map((button) => button.text)).toEqual(["Take photo", "Choose from library", "Cancel"]);
  await act(async () => buttons.find((button) => button.text === choice)!.onPress!());
}

test("the buttons are there while you write, and stay with a draft", async () => {
  await openBox();
  expect(onWriting).toHaveBeenLastCalledWith(true);
  expect(send()).toBeDisabled();
  await fireEvent(input(), "blur");
  expect(onWriting).toHaveBeenLastCalledWith(false);
  expect(screen.queryByRole("button", { name: "Send comment" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Add photo" })).toBeNull();

  await fireEvent.changeText(input(), "Half a thought");
  await fireEvent(input(), "blur");
  expect(onWriting).toHaveBeenLastCalledWith(true);
  expect(send()).toBeEnabled();
});

test("typing @ suggests members by name or email; picking one writes @Name", async () => {
  await openBox();
  expect(mockQuery).toHaveBeenCalledWith("members:list", { workspaceId: "w1" });
  expect(screen.queryByRole("button", { name: /example\.com/ })).toBeNull();

  await fireEvent.changeText(input(), "Hi @");
  const rows = () => screen.queryAllByRole("button", { name: /@/ }).map((row) => row.props.accessibilityLabel);
  expect(rows()).toEqual(["Ann Lee, ann@acme.com", "Omar Rao, omar@example.com"]);
  await fireEvent.changeText(input(), "Hi @ACME");
  expect(rows()).toEqual(["Ann Lee, ann@acme.com"]);
  // Ann matches only by email, so Omar goes above.
  await fireEvent.changeText(input(), "Hi @o");
  expect(rows()).toEqual(["Omar Rao, omar@example.com", "Ann Lee, ann@acme.com"]);
  await fireEvent.changeText(input(), "Hi @zz");
  expect(rows()).toEqual([]);
  await fireEvent.changeText(input(), "Hi @oma");
  expect(rows()).toEqual(["Omar Rao, omar@example.com"]);

  await fireEvent.press(screen.getByRole("button", { name: "Omar Rao, omar@example.com" }));
  expect(input().props.value).toBe("Hi @Omar Rao ");
  expect(rows()).toEqual([]);
});

test("send: each photo is resized, saved as JPEG and uploaded, then the comment is created with the mention and the photos", async () => {
  await openBox();
  expect(send()).toBeDisabled();
  await fireEvent.changeText(input(), "   ");
  expect(send()).toBeDisabled();

  await fireEvent.changeText(input(), "Hi @oma");
  await fireEvent.press(screen.getByRole("button", { name: "Omar Rao, omar@example.com" }));
  await fireEvent.changeText(input(), "Hi @Omar Rao\nsee photo");
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValueOnce({
    canceled: false,
    assets: [
      { uri: "file:///IMG_0412.HEIC", width: 4032, height: 3024, fileName: "IMG_0412.HEIC" },
      { uri: "file:///gone.png", width: 10, height: 10, fileName: "gone.png" },
      { uri: "file:///tall", width: 1000, height: 3000, fileName: null },
    ],
  } as unknown as ImagePicker.ImagePickerResult);
  await choose("Choose from library");
  expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: 8 });
  await fireEvent.press(screen.getByRole("button", { name: "Photo 2, remove" }));
  expect(screen.queryByRole("button", { name: "Photo 3, remove" })).toBeNull();

  await fireEvent.press(send());
  await waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));

  const upload = (uri: string) => `upload ${uri}.out.jpg to https://upload.example {"headers":{"Content-Type":"image/jpeg"},"sessionType":"foreground"}`;
  expect(steps).toEqual([
    "manipulate file:///IMG_0412.HEIC",
    'resize {"width":2048}',
    'save {"format":"jpeg","compress":0.8}',
    "generateUploadUrl",
    upload("file:///IMG_0412.HEIC"),
    "resolve st-5 for i1",
    "manipulate file:///tall",
    'resize {"height":2048}',
    'save {"format":"jpeg","compress":0.8}',
    "generateUploadUrl",
    upload("file:///tall"),
    "resolve st-11 for i1",
    "create",
  ]);
  expect(mockMutations["attachments:generateUploadUrl"]).toHaveBeenCalledWith({ issueId: "i1" });
  expect(mockMutations["comments:create"]).toHaveBeenCalledWith({
    issueId: "i1",
    body: `<p>Hi ${mention}<br>see photo</p><img src="https://cdn.example/st-5" alt="IMG_0412.jpg"><img src="https://cdn.example/st-11" alt="photo.jpg">`,
  });
  // Sent: the box is empty again.
  expect(input().props.value).toBe("");
  expect(screen.queryByRole("button", { name: /^Photo \d, remove$/ })).toBeNull();
  expect(send()).toBeDisabled();
});

test("a photo already within 2048 px is only re-encoded; text is optional", async () => {
  await openBox();
  jest.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValueOnce({ granted: true } as ImagePicker.PermissionResponse);
  jest.mocked(ImagePicker.launchCameraAsync).mockResolvedValueOnce({
    canceled: false,
    assets: [{ uri: "file:///cam.jpg", width: 2048, height: 1536, fileName: null }],
  } as unknown as ImagePicker.ImagePickerResult);
  await choose("Take photo");
  expect(ImagePicker.launchCameraAsync).toHaveBeenCalledWith({ mediaTypes: ["images"] });
  expect(send()).toBeEnabled();
  await fireEvent.press(send());
  await waitFor(() => expect(onSent).toHaveBeenCalled());
  expect(steps.filter((step) => step.startsWith("resize"))).toEqual([]);
  expect(mockMutations["comments:create"]).toHaveBeenCalledWith({ issueId: "i1", body: '<img src="https://cdn.example/st-4" alt="photo.jpg">' });
});

test("without camera access it says so and opens nothing", async () => {
  await openBox();
  jest.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValueOnce({ granted: false } as ImagePicker.PermissionResponse);
  await choose("Take photo");
  expect(alert).toHaveBeenLastCalledWith("Camera access is off", "Allow camera access in Settings to take photos.");
  expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
});

test("a failed send keeps the text and photos and says why; only unexpected failures are reported", async () => {
  // Reporting on, as in a release build with a DSN.
  Object.assign(globalThis, { __DEV__: false });
  configureCrashReporting("https://key@bugsink.example/9");
  Object.assign(globalThis, { __DEV__: true });
  await openBox();
  await fireEvent.changeText(input(), "Draft <b>");
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValueOnce({
    canceled: false,
    assets: [{ uri: "file:///a.jpg", width: 100, height: 100, fileName: "a.jpg" }],
  } as unknown as ImagePicker.ImagePickerResult);
  await choose("Choose from library");

  mockMutations["comments:create"].mockRejectedValueOnce(new ConvexError('Insufficient permissions: requires "member" role'));
  await fireEvent.press(send());
  await waitFor(() => expect(alert).toHaveBeenLastCalledWith("Couldn't send the comment", 'Insufficient permissions: requires "member" role'));
  expect(input().props.value).toBe("Draft <b>");
  expect(screen.getByRole("button", { name: "Photo 1, remove" })).toBeOnTheScreen();
  expect(send()).toBeEnabled();
  expect(Sentry.captureException).not.toHaveBeenCalled();

  // An upload that fails offline never creates the comment, and isn't a crash report.
  jest.mocked(Network.getNetworkStateAsync).mockResolvedValueOnce({ isConnected: false, isInternetReachable: false } as Network.NetworkState);
  jest.mocked(File).mockImplementationOnce(() => ({ size: 1, upload: async () => Promise.reject(new Error("Network request failed")) }) as unknown as File);
  mockMutations["comments:create"].mockClear();
  await fireEvent.press(send());
  await waitFor(() => expect(alert).toHaveBeenLastCalledWith("Couldn't send the comment", "Check your connection and try again."));
  expect(mockMutations["comments:create"]).not.toHaveBeenCalled();
  expect(input().props.value).toBe("Draft <b>");
  expect(onSent).not.toHaveBeenCalled();
  expect(Sentry.captureException).not.toHaveBeenCalled();

  // An upload the server refuses while online is unexpected: reported.
  jest.mocked(File).mockImplementationOnce(() => ({ size: 1, upload: async () => ({ status: 500, body: "", headers: {} }) }) as unknown as File);
  await fireEvent.press(send());
  await waitFor(() => expect(Sentry.captureException).toHaveBeenCalledWith(new Error("Upload failed: 500")));
  expect(alert).toHaveBeenLastCalledWith("Couldn't send the comment", "Check your connection and try again.");
  expect(mockMutations["comments:create"]).not.toHaveBeenCalled();
  jest.mocked(Sentry.captureException).mockClear();

  const error = new Error("[CONVEX M(comments:create)] Server Error");
  mockMutations["comments:create"].mockRejectedValueOnce(error);
  await fireEvent.press(send());
  await waitFor(() => expect(Sentry.captureException).toHaveBeenCalledWith(error));
  expect(alert).toHaveBeenLastCalledWith("Couldn't send the comment", "Check your connection and try again.");
});
