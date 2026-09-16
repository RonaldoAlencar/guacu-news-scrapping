import axios from "axios";
import { pingEvolution, waitForEvolution } from "./pingEvolution";

jest.mock("axios");

const whatsapp = {
  groupId: "1@g.us",
  instanceName: "bot",
  apiKey: "secret",
  apiUrl: "http://192.168.15.200:8080",
  webhookUrl: "",
};

describe("pingEvolution", () => {
  beforeEach(() => {
    (axios.get as jest.Mock).mockReset();
  });
  it("is true when the instance is open", async () => {
    (axios.get as jest.Mock).mockResolvedValue({
      status: 200,
      data: { instance: { state: "open" } },
    });
    await expect(pingEvolution(whatsapp)).resolves.toBe(true);
  });

  it("is false when Evolution returns an error status", async () => {
    (axios.get as jest.Mock).mockResolvedValue({ status: 404, data: {} });
    await expect(pingEvolution({ ...whatsapp, instanceName: "NEWS" })).resolves.toBe(false);
  });
});

describe("waitForEvolution", () => {
  beforeEach(() => {
    (axios.get as jest.Mock).mockReset();
  });
  it("returns true on the first open state", async () => {
    (axios.get as jest.Mock).mockResolvedValue({
      status: 200,
      data: { instance: { state: "open" } },
    });
    await expect(waitForEvolution(whatsapp, { timeoutMs: 200, intervalMs: 20 })).resolves.toBe(true);
    expect(axios.get).toHaveBeenCalledTimes(1);
  });

  it("waits while Evolution refuses the port and then succeeds", async () => {
    (axios.get as jest.Mock)
      .mockRejectedValueOnce(new Error("connect ECONNREFUSED"))
      .mockResolvedValue({
        status: 200,
        data: { instance: { state: "open" } },
      });
    await expect(waitForEvolution(whatsapp, { timeoutMs: 400, intervalMs: 20 })).resolves.toBe(true);
  });

  it("returns false when the instance never opens", async () => {
    (axios.get as jest.Mock).mockRejectedValue(new Error("connect ECONNREFUSED"));
    await expect(waitForEvolution(whatsapp, { timeoutMs: 40, intervalMs: 10 })).resolves.toBe(false);
  });
});
