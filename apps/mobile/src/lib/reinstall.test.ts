import * as SecureStore from "expo-secure-store";

import { clearSessionAfterReinstall } from "./reinstall";

const mockMarker = { exists: false, create: jest.fn() };
jest.mock("expo-file-system", () => ({ File: jest.fn(() => mockMarker), Paths: { document: "/docs" } }));
jest.mock("expo-secure-store", () => ({ setItem: jest.fn() }));

beforeEach(() => jest.clearAllMocks());

test("the first launch after an install empties the stored session, once", () => {
  mockMarker.exists = false;
  clearSessionAfterReinstall("kumotoban-dev");
  expect(SecureStore.setItem).toHaveBeenCalledWith("kumotoban-dev_server", "");
  expect(SecureStore.setItem).toHaveBeenCalledWith("kumotoban-dev_cookie", "{}");
  expect(SecureStore.setItem).toHaveBeenCalledWith("kumotoban-dev_session_data", "{}");
  expect(SecureStore.setItem).toHaveBeenCalledWith("kumotoban-dev_workspace", "");
  expect(SecureStore.setItem).toHaveBeenCalledWith("kumotoban-dev_last_team", "");
  expect(SecureStore.setItem).toHaveBeenCalledWith("kumotoban-dev_push_token", "");
  expect(mockMarker.create).toHaveBeenCalledTimes(1);
});

test("later launches keep the session", () => {
  mockMarker.exists = true;
  clearSessionAfterReinstall("kumotoban-dev");
  expect(SecureStore.setItem).not.toHaveBeenCalled();
  expect(mockMarker.create).not.toHaveBeenCalled();
});
