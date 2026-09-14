import { shouldReplaceExistingJob } from "./BullMQ";

describe("shouldReplaceExistingJob", () => {
  it("replaces finished jobs so unpublished news can be resent", () => {
    expect(shouldReplaceExistingJob("completed")).toBe(true);
    expect(shouldReplaceExistingJob("failed")).toBe(true);
  });

  it("keeps jobs that are still in the queue", () => {
    expect(shouldReplaceExistingJob("waiting")).toBe(false);
    expect(shouldReplaceExistingJob("active")).toBe(false);
    expect(shouldReplaceExistingJob("delayed")).toBe(false);
    expect(shouldReplaceExistingJob("paused")).toBe(false);
  });
});
