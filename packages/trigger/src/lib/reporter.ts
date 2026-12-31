export class TestReporter {
  constructor(
    private baseUrl: string,
    private apiKey: string,
    private workspaceId: string,
    private testRunId: string,
  ) {}

  private async fetch(path: string, method: string, body?: unknown): Promise<Record<string, any>> {
    const url = `${this.baseUrl}/api/v1/workspaces/${this.workspaceId}${path}`;
    const res = await globalThis.fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`API error ${res.status}: ${text}`);
    }
    return (await res.json()) as Record<string, any>;
  }

  async updateRun(data: {
    status: string;
    startedAt?: number;
    completedAt?: number;
    passedSteps?: number;
    failedSteps?: number;
    recordingStorageId?: string;
    summary?: string;
    triggerTaskId?: string;
  }) {
    return this.fetch(`/test-runs/${this.testRunId}`, "PATCH", data);
  }

  async reportStep(data: {
    stepIndex: number;
    status: string;
    actions?: { description: string; timestamp: number }[];
    errorMessage?: string;
    screenshotStorageId?: string;
    durationMs?: number;
    visualDiff?: {
      score: number;
      diffImageStorageId: string;
      referenceImageStorageId: string;
    };
  }) {
    return this.fetch(`/test-runs/${this.testRunId}/steps`, "POST", data);
  }

  async getUploadUrl(): Promise<string> {
    const res = await this.fetch("/storage/upload-url", "POST");
    return res.uploadUrl;
  }

  async uploadFile(buffer: Buffer, contentType: string): Promise<string> {
    const uploadUrl = await this.getUploadUrl();
    const res = await globalThis.fetch(uploadUrl, {
      method: "POST",
      headers: { "Content-Type": contentType },
      body: new Uint8Array(buffer),
    });
    if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
    const json = (await res.json()) as Record<string, any>;
    return json.storageId;
  }
}
